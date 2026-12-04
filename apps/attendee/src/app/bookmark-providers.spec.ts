import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BOOKMARKS_REPOSITORY, BOOKMARK_WRITES, CACHED_READS, CACHE_LIFECYCLE, NETWORK, SessionStore } from '@symposi/angular-core';
import { provideOffline } from './offline.providers';

const scope = { organisationId: 'o1', eventId: 'a' };
const row = (sessionId: string) => ({ id: sessionId, organisationId: 'o1', eventId: 'a', sessionId, createdAt: '2027-01-01T00:00:00.000Z' });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };

let n = 0;
async function setup(options: { online?: boolean } = {}) {
  const { CacheDb, DexieStore } = await import('@symposi/offline');
  const state = { online: options.online ?? true, server: [row('s0')] as ReturnType<typeof row>[] };
  const repo = {
    list: vi.fn(async (_eventId: string) => ({ ok: true as const, value: state.server })),
    add: vi.fn(async (_scope: unknown, sessionId: string) => { state.server = [...state.server, row(sessionId)]; return { ok: true as const, value: { sessionId } }; }),
    remove: vi.fn(async (sessionId: string) => { state.server = state.server.filter((r) => r.sessionId !== sessionId); return { ok: true as const, value: { sessionId } }; }),
  };
  let onlineCallback: (() => void) | null = null;
  TestBed.configureTestingModule({
    providers: [
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: (cb: () => void) => { onlineCallback = cb; return () => undefined; } } },
      { provide: SessionStore, useValue: { userId: signal<string | null>('u1'), expired: signal(false) } },
      { provide: BOOKMARKS_REPOSITORY, useValue: repo },
      provideOffline({ store: new DexieStore(new CacheDb(`bookmarks-test-${++n}`, { indexedDB: new IDBFactory(), IDBKeyRange })) }),
    ],
  });
  const reads = TestBed.inject(CACHED_READS);
  const writes = TestBed.inject(BOOKMARK_WRITES);
  const lifecycle = TestBed.inject(CACHE_LIFECYCLE);
  await lifecycle.bindUser('u1');
  return { state, repo, reads, writes, lifecycle, reconnect: () => { state.online = true; onlineCallback?.(); } };
}

describe('bookmarks through the attendee offline layer', () => {
  it('reads the person’s bookmarks through the cache: one request, then none while fresh', async () => {
    const { reads, repo } = await setup();
    const first = await reads.bookmarks('a');
    await first.done();
    expect(first.get().data.map((b) => b.sessionId)).toEqual(['s0']);
    await (await reads.bookmarks('a')).done();
    expect(repo.list).toHaveBeenCalledTimes(1);
  });

  it('online: a change is stored, sent, and the cached rows match the server without another read', async () => {
    const { reads, writes, repo } = await setup();
    const live = await reads.bookmarks('a');
    await live.done();
    await writes.set(scope, 's1', true);
    await flush();
    expect(repo.add).toHaveBeenCalledTimes(1);
    expect(repo.add).toHaveBeenCalledWith(scope, 's1');
    expect(live.get().data.map((b) => b.sessionId)).toEqual(['s0', 's1']);
    expect(repo.list).toHaveBeenCalledTimes(1);
    expect(await writes.pending('a')).toEqual([]);
  });

  it('offline: changes wait in the outbox in order, with the last one per session winning, and go out on reconnect', async () => {
    const { reads, writes, repo, reconnect, state } = await setup({ online: false });
    await reads.bookmarks('a');
    await writes.set(scope, 's1', true);
    await writes.set(scope, 's2', true);
    await writes.set(scope, 's1', false);
    await flush();
    expect(repo.add).not.toHaveBeenCalled();
    expect(await writes.pending('a')).toEqual([{ sessionId: 's2', bookmarked: true }, { sessionId: 's1', bookmarked: false }]);
    expect(await writes.pending('other-event')).toEqual([]);
    reconnect();
    await flush();
    expect(repo.add.mock.calls.map((c) => c[1])).toEqual(['s2']);
    expect(repo.remove.mock.calls.map((c) => c[0])).toEqual(['s1']);
    expect(await writes.pending('a')).toEqual([]);
    expect(state.server.map((r) => r.sessionId)).toEqual(['s0', 's2']);
  });

  it('subscribers hear the queue change', async () => {
    const { writes } = await setup({ online: false });
    const listener = vi.fn();
    const off = writes.subscribe(listener);
    await flush();
    await writes.set(scope, 's1', true);
    expect(listener).toHaveBeenCalled();
    off();
  });

  it('a write the database refuses is dropped and the cached bookmarks are read again', async () => {
    const { reads, writes, repo } = await setup();
    const live = await reads.bookmarks('a');
    await live.done();
    repo.add.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.not_allowed' } as never);
    await writes.set(scope, 's9', true);
    await flush();
    expect(await writes.pending('a')).toEqual([]);
    expect(live.get().data.map((b) => b.sessionId)).toEqual(['s0']);
  });

  it('a temporary failure keeps the change queued', async () => {
    const { writes, repo } = await setup();
    repo.add.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.generic' } as never);
    await writes.set(scope, 's1', true);
    await flush();
    expect(await writes.pending('a')).toEqual([{ sessionId: 's1', bookmarked: true }]);
  });

  it('sign-out drops unsent changes, and the next person never sends them', async () => {
    const { writes, lifecycle, repo, reconnect, state } = await setup({ online: false });
    await writes.set(scope, 's1', true);
    await lifecycle.clear();
    state.online = true;
    reconnect();
    await flush();
    expect(repo.add).not.toHaveBeenCalled();
  });
});
