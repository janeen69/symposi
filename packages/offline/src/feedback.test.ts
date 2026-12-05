import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LabelKey } from '@symposi/domain';
import { Outbox, type Handler, type HandlerResult } from './outbox';
import { CachedReader } from './reader';
import { TABLES } from './registry';
import { FakeClock, fakeFetcher, freshStore, type Row } from './testing';

// The feedback kind of the outbox, run through the real registry. The handler is a stand-in for the repository.
type Payload = { sessionId: string; rating: number; submittedAt: string };

function setup(over: { online?: boolean } = {}) {
  const { store } = freshStore();
  const clock = new FakeClock();
  const reader = new CachedReader({ store, registry: TABLES, clock, canFetch: () => true });
  const state = { online: over.online ?? true, sent: [] as string[], results: [] as HandlerResult[] };
  const dropped: string[] = [];
  const feedback: Handler = async (payload) => {
    const p = payload as Payload;
    state.sent.push(`${p.sessionId}:${p.rating}`);
    return state.results.shift() ?? { ok: true, apply: { table: 'sessionFeedback', upsert: [{ id: p.sessionId, name: String(p.rating) }] } };
  };
  const bookmark: Handler = async (payload) => {
    state.sent.push(`bookmark:${(payload as { id: string }).id}`);
    return { ok: true };
  };
  const outbox = new Outbox({
    store, reader, clock, handlers: { 'feedback.submit': feedback, 'bookmark.add': bookmark },
    userId: () => 'u1', canSend: () => state.online,
    schedule: () => () => undefined, onDropped: (r) => dropped.push(r.key),
  });
  return { store, reader, clock, state, outbox, dropped };
}

const fb = (sessionId: string, rating: number): Payload => ({ sessionId, rating, submittedAt: '2027-05-01T09:30:00.000Z' });

test('the person’s own feedback is one more per-event table, read with the schedule and not refreshed by hand', () => {
  assert.equal(TABLES.sessionFeedback.scope, 'event');
  assert.equal(TABLES.sessionFeedback.staleMs, 10 * 60_000);
  assert.equal(TABLES.sessionFeedback.minRefreshMs, 30_000);
  assert.equal(TABLES.sessionFeedback.manualRefresh, false);
  assert.equal(TABLES.sessionFeedback.mode, 'cache-first');
});

test('feedback queued offline goes out in order with other writes when back online', async () => {
  const t = setup({ online: false });
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 4), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:s2', { id: 's2' }, 'e1');
  await t.outbox.enqueue('feedback.submit', 'feedback:s3', fb('s3', 2), 'e1');
  assert.equal(t.state.sent.length, 0);
  t.state.online = true;
  await t.outbox.drain();
  assert.deepEqual(t.state.sent, ['s1:4', 'bookmark:s2', 's3:2']);
  assert.deepEqual(await t.outbox.pending(), []);
});

test('several edits of one session’s feedback merge to the last one', async () => {
  const t = setup({ online: false });
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 1), 'e1');
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 3), 'e1');
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 5), 'e1');
  const queued = await t.outbox.pending();
  assert.equal(queued.length, 1);
  assert.equal((queued[0].payload as Payload).rating, 5);
  t.state.online = true;
  await t.outbox.drain();
  assert.deepEqual(t.state.sent, ['s1:5']);
});

test('a temporary failure keeps the feedback and everything behind it queued', async () => {
  const t = setup();
  t.state.results.push({ ok: false, labelKey: 'content.error.generic' });
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 4), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:s2', { id: 's2' }, 'e1');
  await t.outbox.drain();
  assert.deepEqual(t.state.sent, ['s1:4']);
  assert.deepEqual((await t.outbox.pending()).map((o) => [o.key, o.attempts]), [['feedback:s1', 1], ['bookmark:s2', 0]]);
});

test('feedback the server refuses for good is dropped and reported, and later writes still go out', async () => {
  const t = setup();
  t.state.results.push({ ok: false, labelKey: 'feedback.error.not_sent' as LabelKey, permanent: true });
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 4), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:s2', { id: 's2' }, 'e1');
  await t.outbox.drain();
  assert.deepEqual(t.dropped, ['feedback:s1']);
  assert.deepEqual(t.state.sent, ['s1:4', 'bookmark:s2']);
  assert.deepEqual(await t.outbox.pending(), []);
});

test('accepted feedback updates the cached rows without a request', async () => {
  const t = setup();
  await t.reader.bindUser('u1');
  const f = fakeFetcher([{ id: 's0', name: '3' }]);
  const live = await t.reader.read<Row>('sessionFeedback', 'e1', f.fetcher);
  await live.done();
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 4), 'e1');
  await t.outbox.drain();
  assert.deepEqual(live.get().data.map((r) => r.id), ['s0', 's1']);
  await t.outbox.enqueue('feedback.submit', 'feedback:s0', fb('s0', 5), 'e1'); // an edit replaces the stored row
  await t.outbox.drain();
  assert.deepEqual(live.get().data.map((r) => [r.id, r.name]), [['s0', '5'], ['s1', '4']]);
  assert.equal(f.state.calls, 1);
});

test('sign-out empties unsent feedback and the cached rows; the next person never has it sent', async () => {
  const t = setup({ online: false });
  await t.reader.bindUser('u1');
  await (await t.reader.read<Row>('sessionFeedback', 'e1', fakeFetcher([{ id: 's0', name: '3' }]).fetcher)).done();
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 4), 'e1');
  await t.reader.clearAll();
  assert.deepEqual(await t.store.listOutbox(), []);
  assert.deepEqual(await t.store.getRows('sessionFeedback', 'e1'), []);
  t.state.online = true;
  await t.outbox.drain();
  assert.deepEqual(t.state.sent, []);
});

test('losing access to an event drops its queued feedback and cached rows', async () => {
  const t = setup();
  await t.reader.bindUser('u1');
  const list = fakeFetcher([{ id: 'e1', name: 'A' }, { id: 'e2', name: 'B' }]);
  await (await t.reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  await (await t.reader.read<Row>('sessionFeedback', 'e1', fakeFetcher([{ id: 's0', name: '3' }]).fetcher)).done();
  t.state.online = false;
  await t.outbox.enqueue('feedback.submit', 'feedback:s1', fb('s1', 4), 'e1');
  await t.outbox.enqueue('feedback.submit', 'feedback:s9', fb('s9', 2), 'e2');
  list.state.rows = [{ id: 'e2', name: 'B' }];
  t.clock.advance(11 * 60_000);
  await (await t.reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  assert.deepEqual((await t.store.listOutbox()).map((o) => o.scopeId), ['e2']);
  assert.deepEqual(await t.store.getRows('sessionFeedback', 'e1'), []);
});
