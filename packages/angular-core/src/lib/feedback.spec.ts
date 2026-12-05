import { TestBed } from '@angular/core/testing';
import { createEventLabelResolver } from '@symposi/labels';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, type CachedReads } from './cached-reads';
import { FEEDBACK_WRITES, FeedbackStore, type FeedbackWrites, type PendingFeedback } from './feedback';
import { NETWORK } from './network';
import { FEEDBACK_REPOSITORY } from './symposi';

const event = (id: string) => ({ id, organisationId: 'o', slug: id, name: id, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const open = (store: ActiveEventStore, id: string) => store.resolution.set({ kind: 'found', event: event(id), labels: createEventLabelResolver(id, []) });
const flush = async () => { for (let i = 0; i < 10; i++) { TestBed.tick(); await Promise.resolve(); } };
const row = (sessionId: string, rating = 4) => ({ id: sessionId, organisationId: 'o', eventId: 'a', sessionId, rating, comment: null, submittedAt: '2027-01-01T00:00:00Z', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' });

function setup(stored: ReturnType<typeof row>[] = []) {
  const listeners = new Set<(v: { data: ReturnType<typeof row>[] }) => void>();
  let data = stored;
  const live = { get: () => ({ data }), subscribe: (l: (v: { data: ReturnType<typeof row>[] }) => void) => (listeners.add(l), () => listeners.delete(l)), done: async () => ({ data }) };
  const reads = { feedback: vi.fn(async (_id: string) => live) };
  let queue: PendingFeedback[] = [];
  const notify = new Set<() => void>();
  const refused = new Set<(eventId: string, sessionId: string) => void>();
  const gate = { hold: null as Promise<void> | null };
  const writes: FeedbackWrites = {
    submit: vi.fn(async (input) => {
      if (gate.hold) await gate.hold;
      queue = [...queue.filter((p) => p.sessionId !== input.sessionId), { sessionId: input.sessionId, rating: input.rating, comment: input.comment ?? null, submittedAt: input.submittedAt ?? '' }];
      notify.forEach((n) => n());
    }),
    pending: async (id) => (id === 'a' || id === 'b' ? queue : []),
    subscribe: (l) => (notify.add(l), () => notify.delete(l)),
    onRefused: (l) => (refused.add(l), () => refused.delete(l)),
  };
  TestBed.configureTestingModule({ providers: [{ provide: CACHED_READS, useValue: reads as unknown as CachedReads }, { provide: FEEDBACK_WRITES, useValue: writes }] });
  const active = TestBed.inject(ActiveEventStore);
  open(active, 'a');
  return {
    active, reads, writes, gate,
    store: TestBed.inject(FeedbackStore),
    push: (rows: ReturnType<typeof row>[]) => { data = rows; listeners.forEach((l) => l({ data })); },
    drain: (sent: string[]) => { queue = queue.filter((p) => !sent.includes(p.sessionId)); notify.forEach((n) => n()); },
    refuse: (sessionId: string) => { queue = queue.filter((p) => p.sessionId !== sessionId); notify.forEach((n) => n()); refused.forEach((l) => l('a', sessionId)); },
  };
}

describe('FeedbackStore', () => {
  it('shows the stored feedback of the open event', async () => {
    const { store, reads } = setup([row('s1', 5)]);
    await flush();
    expect(reads.feedback).toHaveBeenCalledWith('a');
    expect(store.own('s1')).toEqual({ rating: 5, comment: null, submittedAt: '2027-01-01T00:00:00Z', pending: false });
    expect(store.own('s2')).toBeNull();
  });

  it('a submission shows at once, before the write has finished, and is pending until it is sent', async () => {
    const { store, gate } = setup();
    await flush();
    let release!: () => void;
    gate.hold = new Promise((r) => { release = r; });
    const done = store.submit('s1', { rating: 4, comment: 'Good' });
    expect(store.own('s1')).toMatchObject({ rating: 4, comment: 'Good', pending: true });
    expect(store.isPending('s1')).toBe(true);
    release();
    expect(await done).toEqual({ ok: true });
  });

  it('sends the open event, the session, the trimmed comment and a device time', async () => {
    const { store, writes } = setup();
    await flush();
    await store.submit('s1', { rating: 3, comment: '  Fine  ' });
    expect(writes.submit).toHaveBeenCalledWith(expect.objectContaining({ organisationId: 'o', eventId: 'a', sessionId: 's1', rating: 3, comment: 'Fine', submittedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) }));
  });

  it('a blank comment is sent as none', async () => {
    const { store, writes } = setup();
    await flush();
    await store.submit('s1', { rating: 3, comment: '   ' });
    expect(writes.submit).toHaveBeenCalledWith(expect.objectContaining({ comment: null }));
  });

  it('bad input is refused with a label key and nothing is queued', async () => {
    const { store, writes } = setup();
    await flush();
    expect(await store.submit('s1', { rating: null })).toEqual({ ok: false, labelKey: 'feedback.error.rating_required' });
    expect(await store.submit('s1', { rating: 9 })).toEqual({ ok: false, labelKey: 'feedback.error.rating_required' });
    expect(await store.submit('s1', { rating: 3, comment: 'x'.repeat(2001) })).toEqual({ ok: false, labelKey: 'feedback.error.comment_too_long' });
    expect(writes.submit).not.toHaveBeenCalled();
    expect(store.own('s1')).toBeNull();
  });

  it('repeated edits end on the last one and a queued edit shows over the stored row', async () => {
    const { store } = setup([row('s1', 2)]);
    await flush();
    await store.submit('s1', { rating: 3 });
    await store.submit('s1', { rating: 5, comment: 'Better' });
    expect(store.own('s1')).toMatchObject({ rating: 5, comment: 'Better', pending: true });
  });

  it('a refresh landing first does not undo a queued submission; once sent, the rows take over', async () => {
    const { store, push, drain } = setup();
    await flush();
    await store.submit('s1', { rating: 4 });
    push([]); // a refresh that has not seen the write yet
    expect(store.own('s1')?.rating).toBe(4);
    push([row('s1', 4)]);
    drain(['s1']);
    await flush();
    expect(store.own('s1')).toMatchObject({ rating: 4, pending: false });
    expect(store.isPending('s1')).toBe(false);
  });

  it('a submission the server refused is dropped, falls back to the stored row and reports a label key until the next try', async () => {
    const { store, refuse } = setup([row('s1', 2)]);
    await flush();
    await store.submit('s1', { rating: 5 });
    refuse('s1');
    await flush();
    expect(store.own('s1')).toMatchObject({ rating: 2, pending: false });
    expect(store.error('s1')).toBe('feedback.error.not_sent');
    await store.submit('s1', { rating: 4 });
    expect(store.error('s1')).toBeNull();
  });

  it('empties when another event opens and reads the new one; a late answer for the old one is ignored', async () => {
    const { store, active, reads } = setup([row('s1')]);
    await flush();
    let late!: (l: unknown) => void;
    reads.feedback.mockImplementationOnce(() => new Promise((r) => { late = r; }) as never);
    open(active, 'b');
    await flush();
    expect(store.own('s1')).toBeNull();
    active.clear();
    await flush();
    late({ get: () => ({ data: [row('x')] }), subscribe: () => () => undefined, done: async () => ({ data: [] }) });
    await flush();
    expect(store.own('x')).toBeNull();
    open(active, 'a');
    await flush();
    expect(reads.feedback).toHaveBeenLastCalledWith('a');
    expect(store.own('s1')).not.toBeNull();
  });

  it('does nothing when no event is open', async () => {
    const { store, active, writes } = setup();
    await flush();
    active.clear();
    await flush();
    expect(await store.submit('s1', { rating: 3 })).toEqual({ ok: false, labelKey: 'content.error.generic' });
    expect(writes.submit).not.toHaveBeenCalled();
  });
});

describe('default FEEDBACK_WRITES', () => {
  const input = { organisationId: 'o', eventId: 'a', sessionId: 's1', rating: 4, comment: null };
  function plain(online: boolean, result: { ok: boolean; labelKey?: string } = { ok: true }) {
    const repo = { submit: vi.fn(async () => result) };
    TestBed.configureTestingModule({ providers: [{ provide: FEEDBACK_REPOSITORY, useValue: repo }, { provide: NETWORK, useValue: { isOnline: () => online, onOnline: () => () => undefined } }] });
    return { repo, writes: TestBed.inject(FEEDBACK_WRITES) };
  }

  it('sends straight away when online and queues nothing', async () => {
    const { repo, writes } = plain(true);
    await writes.submit(input);
    expect(repo.submit).toHaveBeenCalledWith(input);
    expect(await writes.pending('a')).toEqual([]);
  });

  it('sends nothing when offline', async () => {
    const { repo, writes } = plain(false);
    await writes.submit(input);
    expect(repo.submit).not.toHaveBeenCalled();
  });

  it('tells listeners when the server refuses it', async () => {
    const { writes } = plain(true, { ok: false, labelKey: 'feedback.error.not_sent' });
    const heard = vi.fn();
    writes.onRefused(heard);
    await writes.submit(input);
    expect(heard).toHaveBeenCalledWith('a', 's1');
  });
});
