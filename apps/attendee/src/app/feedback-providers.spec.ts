import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BOOKMARKS_REPOSITORY, BOOKMARK_WRITES, CACHED_READS, CACHE_LIFECYCLE, FEEDBACK_REPOSITORY, FEEDBACK_WRITES, NETWORK, SessionStore } from '@symposi/angular-core';
import { provideOffline } from './offline.providers';

const scope = { organisationId: 'o1', eventId: 'a' };
const stored = (sessionId: string, rating: number) => ({ id: sessionId, organisationId: 'o1', eventId: 'a', sessionId, rating, comment: null as string | null, submittedAt: '2027-01-01T00:00:00.000Z', createdAt: '2027-01-01T00:00:01.000Z', updatedAt: '2027-01-01T00:00:01.000Z' });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };

let n = 0;
async function setup(options: { online?: boolean } = {}) {
  const { CacheDb, DexieStore } = await import('@symposi/offline');
  const state = { online: options.online ?? true, server: [stored('s0', 3)] as ReturnType<typeof stored>[] };
  const repo = {
    listOwn: vi.fn(async (_eventId: string) => ({ ok: true as const, value: state.server })),
    submit: vi.fn(async (input: { sessionId: string; rating: number; comment?: string | null }) => {
      const r = { ...stored(input.sessionId, input.rating), comment: input.comment ?? null };
      state.server = [...state.server.filter((s) => s.sessionId !== input.sessionId), r];
      return { ok: true as const, value: r };
    }),
  };
  const bookmarks = { list: vi.fn(async () => ({ ok: true as const, value: [] })), add: vi.fn(async () => ({ ok: true as const, value: { sessionId: 'x' } })), remove: vi.fn(async () => ({ ok: true as const, value: { sessionId: 'x' } })) };
  let onlineCallback: (() => void) | null = null;
  TestBed.configureTestingModule({
    providers: [
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: (cb: () => void) => { onlineCallback = cb; return () => undefined; } } },
      { provide: SessionStore, useValue: { userId: signal<string | null>('u1'), expired: signal(false) } },
      { provide: FEEDBACK_REPOSITORY, useValue: repo },
      { provide: BOOKMARKS_REPOSITORY, useValue: bookmarks },
      provideOffline({ store: new DexieStore(new CacheDb(`feedback-test-${++n}`, { indexedDB: new IDBFactory(), IDBKeyRange })) }),
    ],
  });
  const reads = TestBed.inject(CACHED_READS);
  const writes = TestBed.inject(FEEDBACK_WRITES);
  const lifecycle = TestBed.inject(CACHE_LIFECYCLE);
  await lifecycle.bindUser('u1');
  return { state, repo, bookmarks, reads, writes, lifecycle, reconnect: () => { state.online = true; onlineCallback?.(); } };
}

const input = (sessionId: string, rating: number, comment: string | null = null) => ({ ...scope, sessionId, rating, comment, submittedAt: '2027-01-01T09:00:00.000Z' });

describe('feedback through the attendee offline layer', () => {
  it('reads the person’s own feedback through the cache: one request, then none while fresh', async () => {
    const { reads, repo } = await setup();
    const first = await reads.feedback('a');
    await first.done();
    expect(first.get().data.map((f) => [f.sessionId, f.rating])).toEqual([['s0', 3]]);
    await (await reads.feedback('a')).done();
    expect(repo.listOwn).toHaveBeenCalledTimes(1);
  });

  it('the schedule read keeps the person’s feedback fresh with it', async () => {
    const { reads, repo } = await setup();
    await (await reads.schedule('a')).done();
    await flush();
    expect(repo.listOwn).toHaveBeenCalledWith('a');
  });

  it('online: a submission is stored, sent, and the cached rows match the server without another read', async () => {
    const { reads, writes, repo } = await setup();
    const live = await reads.feedback('a');
    await live.done();
    await writes.submit(input('s1', 5, 'Great'));
    await flush();
    expect(repo.submit).toHaveBeenCalledTimes(1);
    expect(live.get().data.map((f) => [f.sessionId, f.rating, f.comment])).toEqual([['s0', 3, null], ['s1', 5, 'Great']]);
    expect(repo.listOwn).toHaveBeenCalledTimes(1);
    expect(await writes.pending('a')).toEqual([]);
  });

  it('offline: edits wait in the outbox, the last per session wins, and they go out on reconnect', async () => {
    const { reads, writes, repo, reconnect } = await setup({ online: false });
    await reads.feedback('a');
    await writes.submit(input('s1', 2));
    await writes.submit(input('s2', 4, 'ok'));
    await writes.submit(input('s1', 5, 'changed my mind'));
    await flush();
    expect(repo.submit).not.toHaveBeenCalled();
    expect(await writes.pending('a')).toEqual([
      { sessionId: 's2', rating: 4, comment: 'ok', submittedAt: '2027-01-01T09:00:00.000Z' },
      { sessionId: 's1', rating: 5, comment: 'changed my mind', submittedAt: '2027-01-01T09:00:00.000Z' },
    ]);
    expect(await writes.pending('other-event')).toEqual([]);
    reconnect();
    await flush();
    expect(repo.submit.mock.calls.map((c) => [c[0].sessionId, c[0].rating])).toEqual([['s2', 4], ['s1', 5]]);
    expect(await writes.pending('a')).toEqual([]);
  });

  it('feedback and bookmarks share one queue but never see each other’s writes', async () => {
    const { writes, reconnect } = await setup({ online: false });
    const bookmarkWrites = TestBed.inject(BOOKMARK_WRITES);
    await bookmarkWrites.set(scope, 's1', true);
    await writes.submit(input('s1', 4));
    expect((await writes.pending('a')).map((p) => p.sessionId)).toEqual(['s1']);
    expect(await bookmarkWrites.pending('a')).toEqual([{ sessionId: 's1', bookmarked: true }]);
    reconnect();
    await flush();
  });

  it('a submission the database refuses is dropped, reported, and the cached rows are read again', async () => {
    const { reads, writes, repo } = await setup();
    const live = await reads.feedback('a');
    await live.done();
    const refused = vi.fn();
    writes.onRefused(refused);
    repo.submit.mockResolvedValueOnce({ ok: false, labelKey: 'feedback.error.not_sent' } as never);
    await writes.submit(input('s9', 5));
    await flush();
    expect(await writes.pending('a')).toEqual([]);
    expect(refused).toHaveBeenCalledWith('a', 's9');
    expect(live.get().data.map((f) => f.sessionId)).toEqual(['s0']);
  });

  it('a temporary failure keeps the submission queued', async () => {
    const { writes, repo } = await setup();
    repo.submit.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.generic' } as never);
    await writes.submit(input('s1', 4));
    await flush();
    expect((await writes.pending('a')).map((p) => p.sessionId)).toEqual(['s1']);
  });

  it('sign-out drops unsent feedback, and the next person never sends it', async () => {
    const { writes, lifecycle, repo, reconnect, state } = await setup({ online: false });
    await writes.submit(input('s1', 4));
    await lifecycle.clear();
    state.online = true;
    reconnect();
    await flush();
    expect(repo.submit).not.toHaveBeenCalled();
  });
});
