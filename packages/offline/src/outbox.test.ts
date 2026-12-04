import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LabelKey } from '@symposi/domain';
import { Outbox, type Handler, type HandlerResult } from './outbox';
import { CachedReader } from './reader';
import { TABLES } from './registry';
import { FakeClock, fakeFetcher, freshStore, type Row } from './testing';

type Sent = { kind: string; payload: unknown };

function setup(over: { online?: boolean; userId?: string | null } = {}) {
  const { store } = freshStore();
  const clock = new FakeClock();
  const reader = new CachedReader({ store, registry: TABLES, clock, canFetch: () => true });
  const state = { online: over.online ?? true, userId: over.userId === undefined ? 'u1' : over.userId, sent: [] as Sent[], results: [] as HandlerResult[], gate: null as Promise<void> | null };
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const dropped: string[] = [];
  const handler: Handler = async (payload, record) => {
    if (state.gate) await state.gate;
    state.sent.push({ kind: record.kind, payload });
    return state.results.shift() ?? { ok: true, apply: { table: 'bookmarks', upsert: [{ id: (payload as { id: string }).id }] } };
  };
  const outbox = new Outbox({
    store, reader, clock,
    handlers: { 'bookmark.add': handler, 'bookmark.remove': async (payload, record) => { state.sent.push({ kind: record.kind, payload }); return state.results.shift() ?? { ok: true, apply: { table: 'bookmarks', remove: [(payload as { id: string }).id] } }; } },
    userId: () => state.userId, canSend: () => state.online,
    schedule: (fn, ms) => { const t = { fn, ms, cancelled: false }; timers.push(t); return () => { t.cancelled = true; }; },
    onDropped: (r) => dropped.push(r.key),
    newId: (() => { let n = 0; return () => `op-${++n}`; })(),
  });
  return { store, reader, clock, state, outbox, timers, dropped };
}

const bm = (id: string) => ({ id });

test('a write is stored first and nothing is sent while offline; it is sent, in order, when back online', async () => {
  const t = setup({ online: false });
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e1');
  await t.outbox.enqueue('bookmark.remove', 'bookmark:a', bm('a'), 'e1'); // replaces the first
  assert.equal(t.state.sent.length, 0);
  assert.deepEqual((await t.outbox.pending()).map((o) => [o.key, o.kind]), [['bookmark:b', 'bookmark.add'], ['bookmark:a', 'bookmark.remove']]);
  t.state.online = true;
  await t.outbox.drain();
  assert.deepEqual(t.state.sent.map((s) => [s.kind, (s.payload as { id: string }).id]), [['bookmark.add', 'b'], ['bookmark.remove', 'a']]);
  assert.deepEqual(await t.outbox.pending(), []);
});

test('toggling one bookmark many times leaves one queued write with the final state', async () => {
  const t = setup({ online: false });
  for (let i = 0; i < 10; i++) await t.outbox.enqueue(i % 2 ? 'bookmark.remove' : 'bookmark.add', 'bookmark:a', bm('a'), 'e1');
  const queued = await t.outbox.pending();
  assert.equal(queued.length, 1);
  assert.equal(queued[0].kind, 'bookmark.remove');
});

test('a queued write survives a reload: a new outbox over the same store sends it', async () => {
  const t = setup({ online: false });
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  const again = new Outbox({
    store: t.store, reader: t.reader, userId: () => 'u1', canSend: () => true,
    handlers: { 'bookmark.add': async (p) => { t.state.sent.push({ kind: 'bookmark.add', payload: p }); return { ok: true }; } },
  });
  await again.drain();
  assert.equal(t.state.sent.length, 1);
  assert.deepEqual(await again.pending(), []);
});

test('a temporary failure keeps the write first in line, holds later ones, and retries with a growing delay', async () => {
  const t = setup();
  t.state.results.push({ ok: false, labelKey: 'content.error.generic' });
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e1');
  await t.outbox.drain();
  assert.deepEqual(t.state.sent.map((s) => (s.payload as { id: string }).id), ['a']); // b waited behind a
  const queued = await t.outbox.pending();
  assert.deepEqual(queued.map((o) => [o.key, o.attempts, o.lastError]), [['bookmark:a', 1, 'content.error.generic'], ['bookmark:b', 0, null]]);
  const first = t.timers.at(-1)!;
  assert.equal(first.ms, 5_000);
  t.state.results.push({ ok: false, labelKey: 'content.error.generic' });
  first.fn();
  await t.outbox.drain();
  assert.equal(t.timers.at(-1)!.ms, 10_000);
  first.fn();
  await t.outbox.drain();
  assert.deepEqual(await t.outbox.pending(), []);
  assert.deepEqual(t.state.sent.map((s) => (s.payload as { id: string }).id), ['a', 'a', 'a', 'b']);
});

test('a permanent refusal drops only that write, reports it, and later writes still go out', async () => {
  const t = setup();
  t.state.results.push({ ok: false, labelKey: 'content.error.not_allowed' as LabelKey, permanent: true });
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e1');
  await t.outbox.drain();
  assert.deepEqual(t.dropped, ['bookmark:a']);
  assert.deepEqual(t.state.sent.map((s) => (s.payload as { id: string }).id), ['a', 'b']);
  assert.deepEqual(await t.outbox.pending(), []);
});

test('a kind with no handler is dropped rather than blocking the queue', async () => {
  const t = setup();
  await t.outbox.enqueue('mystery', 'k', {}, 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e1');
  await t.outbox.drain();
  assert.deepEqual(t.dropped, ['k']);
  assert.equal(t.state.sent.length, 1);
});

test('nothing is sent without a signed-in person, and enqueueing needs one', async () => {
  const t = setup({ userId: null });
  await assert.rejects(t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1'));
  assert.deepEqual(await t.outbox.pending(), []);
});

test('an accepted write updates the cached rows without a request, and leaves the refresh time alone', async () => {
  const t = setup();
  await t.reader.bindUser('u1');
  const f = fakeFetcher([{ id: 'x', name: 'x' }]);
  const live = await t.reader.read<Row>('bookmarks', 'e1', f.fetcher);
  await live.done();
  const refreshed = live.get().lastRefreshedAt;
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  await t.outbox.drain();
  assert.deepEqual(live.get().data.map((r) => r.id), ['x', 'a']);
  assert.equal(live.get().lastRefreshedAt, refreshed);
  assert.equal(f.state.calls, 1);
  await t.outbox.enqueue('bookmark.remove', 'bookmark:x', bm('x'), 'e1');
  await t.outbox.drain();
  assert.deepEqual(live.get().data.map((r) => r.id), ['a']);
});

test('sign-out and a different user empty the queue, and an answer arriving afterwards changes nothing', async () => {
  const t = setup();
  await t.reader.bindUser('u1');
  let release!: () => void;
  t.state.gate = new Promise<void>((r) => { release = r; });
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e1');
  const draining = t.outbox.drain();
  await new Promise((r) => setTimeout(r, 5));
  await t.reader.clearAll(); // sign-out while the first write is in flight
  t.state.userId = null;
  t.state.gate = null;
  release();
  await draining;
  assert.deepEqual(await t.store.listOutbox(), []);
  assert.deepEqual(await t.store.getRows('bookmarks', 'e1'), []);
  assert.deepEqual(t.state.sent.map((s) => (s.payload as { id: string }).id), ['a'], 'b was never sent');

  const other = setup();
  await other.reader.bindUser('u1');
  await other.store.enqueue({ id: 'x', userId: 'u1', scopeId: 'e1', kind: 'bookmark.add', key: 'bookmark:a', payload: bm('a'), createdAt: 1, attempts: 0, lastError: null });
  await other.reader.bindUser('u2'); // the next person on the device
  assert.deepEqual(await other.store.listOutbox(), []);
});

test('losing access to an event drops its queued writes with its rows; other events keep theirs', async () => {
  const t = setup();
  await t.reader.bindUser('u1');
  const list = fakeFetcher([{ id: 'e1', name: 'A' }, { id: 'e2', name: 'B' }]);
  await (await t.reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  t.state.online = false;
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e2');
  list.state.rows = [{ id: 'e2', name: 'B' }];
  t.clock.advance(11 * 60_000);
  await (await t.reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  assert.deepEqual((await t.store.listOutbox()).map((o) => o.scopeId), ['e2']);
});

test('the foreground and reconnect triggers send, and stop() removes them', async () => {
  const t = setup({ online: false });
  const callbacks: { fg: (() => void)[]; on: (() => void)[] } = { fg: [], on: [] };
  const offs: string[] = [];
  t.outbox.start({ onForeground: (cb) => { callbacks.fg.push(cb); return () => offs.push('fg'); }, onOnline: (cb) => { callbacks.on.push(cb); return () => offs.push('on'); } });
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  assert.equal(t.state.sent.length, 0);
  t.state.online = true;
  callbacks.on[0]();
  await t.outbox.drain();
  assert.equal(t.state.sent.length, 1);
  t.outbox.stop();
  assert.deepEqual(offs.sort(), ['fg', 'on']);
});

test('subscribers hear every change to the queue', async () => {
  const t = setup({ online: false });
  let n = 0;
  const off = t.outbox.subscribe(() => n++);
  await t.outbox.enqueue('bookmark.add', 'bookmark:a', bm('a'), 'e1');
  assert.equal(n, 1);
  t.state.online = true;
  await t.outbox.drain();
  assert.equal(n, 2);
  off();
  await t.outbox.enqueue('bookmark.add', 'bookmark:b', bm('b'), 'e1');
  assert.equal(n, 2);
});
