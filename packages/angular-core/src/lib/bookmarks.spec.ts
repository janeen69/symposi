import { TestBed } from '@angular/core/testing';
import { createEventLabelResolver } from '@symposi/labels';
import { ActiveEventStore } from './active-event';
import { BOOKMARK_WRITES, BookmarkStore, type BookmarkWrites, type PendingBookmark } from './bookmarks';
import { CACHED_READS, type CachedReads } from './cached-reads';
import { NETWORK } from './network';
import { BOOKMARKS_REPOSITORY } from './symposi';

const event = (id: string) => ({ id, organisationId: 'o', slug: id, name: id, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const open = (store: ActiveEventStore, id: string) => store.resolution.set({ kind: 'found', event: event(id), labels: createEventLabelResolver(id, []) });
const flush = async () => { for (let i = 0; i < 10; i++) { TestBed.tick(); await Promise.resolve(); } };
const row = (sessionId: string) => ({ id: sessionId, organisationId: 'o', eventId: 'a', sessionId, createdAt: '2027-01-01T00:00:00Z' });

function setup(stored: string[] = []) {
  const listeners = new Set<(v: { data: ReturnType<typeof row>[] }) => void>();
  let data = stored.map(row);
  const live = { get: () => ({ data }), subscribe: (l: (v: { data: ReturnType<typeof row>[] }) => void) => (listeners.add(l), () => listeners.delete(l)), done: async () => ({ data }) };
  const reads = { bookmarks: vi.fn(async (_id: string) => live) };
  let queue: PendingBookmark[] = [];
  const notify = new Set<() => void>();
  const gate = { hold: null as Promise<void> | null };
  const writes: BookmarkWrites = {
    set: vi.fn(async (_scope, sessionId, bookmarked) => {
      if (gate.hold) await gate.hold;
      queue = [...queue.filter((p) => p.sessionId !== sessionId), { sessionId, bookmarked }];
      notify.forEach((n) => n());
    }),
    pending: async (id) => (id === 'a' || id === 'b' ? queue : []),
    subscribe: (l) => (notify.add(l), () => notify.delete(l)),
  };
  TestBed.configureTestingModule({ providers: [{ provide: CACHED_READS, useValue: reads as unknown as CachedReads }, { provide: BOOKMARK_WRITES, useValue: writes }] });
  const active = TestBed.inject(ActiveEventStore);
  open(active, 'a');
  return {
    active, reads, writes, gate,
    store: TestBed.inject(BookmarkStore),
    push: (ids: string[]) => { data = ids.map(row); listeners.forEach((l) => l({ data })); },
    drain: (sent: string[]) => { queue = queue.filter((p) => !sent.includes(p.sessionId)); notify.forEach((n) => n()); },
  };
}

describe('BookmarkStore', () => {
  it('shows the stored bookmarks of the open event', async () => {
    const { store, reads } = setup(['s1']);
    await flush();
    expect(reads.bookmarks).toHaveBeenCalledWith('a');
    expect(store.isBookmarked('s1')).toBe(true);
    expect(store.isBookmarked('s2')).toBe(false);
  });

  it('a toggle shows at once, before the write has finished, and is pending until it is sent', async () => {
    const { store, gate } = setup();
    await flush();
    let release!: () => void;
    gate.hold = new Promise((r) => { release = r; });
    const done = store.toggle('s1');
    expect(store.isBookmarked('s1')).toBe(true);
    expect(store.isPending('s1')).toBe(true);
    release();
    await done;
    expect(store.isBookmarked('s1')).toBe(true);
  });

  it('repeated taps end on the last state and send one change per session', async () => {
    const { store, writes } = setup();
    await flush();
    await store.toggle('s1');
    await store.toggle('s1');
    await store.toggle('s1');
    expect(store.isBookmarked('s1')).toBe(true);
    expect(writes.set).toHaveBeenCalledTimes(3);
    expect((await writes.pending('a')).length).toBe(1);
  });

  it('removing a stored bookmark hides it while the removal is queued', async () => {
    const { store } = setup(['s1']);
    await flush();
    await store.toggle('s1');
    expect(store.isBookmarked('s1')).toBe(false);
    expect(store.isPending('s1')).toBe(true);
  });

  it('a refresh landing first does not undo a queued change; once sent, the rows take over', async () => {
    const { store, push, drain } = setup();
    await flush();
    await store.toggle('s1');
    push([]); // a refresh that has not seen the write yet
    expect(store.isBookmarked('s1')).toBe(true);
    push(['s1']);
    drain(['s1']);
    await flush();
    expect(store.isBookmarked('s1')).toBe(true);
    expect(store.isPending('s1')).toBe(false);
  });

  it('a refused write that is dropped from the queue falls back to the stored rows', async () => {
    const { store, drain } = setup();
    await flush();
    await store.toggle('s1');
    drain(['s1']); // dropped by the outbox, nothing applied
    await flush();
    expect(store.isBookmarked('s1')).toBe(false);
    expect(store.isPending('s1')).toBe(false);
  });

  it('empties when another event opens and reads the new one; a late answer for the old one is ignored', async () => {
    const { store, active, reads } = setup(['s1']);
    await flush();
    let late!: (l: unknown) => void;
    reads.bookmarks.mockImplementationOnce(() => new Promise((r) => { late = r; }) as never);
    open(active, 'b');
    await flush();
    expect(store.isBookmarked('s1')).toBe(false);
    active.clear();
    await flush();
    late({ get: () => ({ data: [row('x')] }), subscribe: () => () => undefined, done: async () => ({ data: [] }) });
    await flush();
    expect(store.isBookmarked('x')).toBe(false);
    open(active, 'a');
    await flush();
    expect(reads.bookmarks).toHaveBeenLastCalledWith('a');
    expect(store.isBookmarked('s1')).toBe(true);
  });

  it('does nothing when no event is open', async () => {
    const { store, active, writes } = setup();
    await flush();
    active.clear();
    await flush();
    await store.toggle('s1');
    expect(writes.set).not.toHaveBeenCalled();
  });
});

describe('default BOOKMARK_WRITES', () => {
  function plain(online: boolean) {
    const repo = { add: vi.fn(async () => ({ ok: true })), remove: vi.fn(async () => ({ ok: true })) };
    TestBed.configureTestingModule({ providers: [{ provide: BOOKMARKS_REPOSITORY, useValue: repo }, { provide: NETWORK, useValue: { isOnline: () => online, onOnline: () => () => undefined } }] });
    return { repo, writes: TestBed.inject(BOOKMARK_WRITES) };
  }
  const scope = { organisationId: 'o', eventId: 'a' };

  it('sends straight away when online and queues nothing', async () => {
    const { repo, writes } = plain(true);
    await writes.set(scope, 's1', true);
    await writes.set(scope, 's1', false);
    expect(repo.add).toHaveBeenCalledWith(scope, 's1');
    expect(repo.remove).toHaveBeenCalledWith('s1');
    expect(await writes.pending('a')).toEqual([]);
  });

  it('sends nothing when offline', async () => {
    const { repo, writes } = plain(false);
    await writes.set(scope, 's1', true);
    expect(repo.add).not.toHaveBeenCalled();
  });
});
