import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CachedReader } from './reader';
import { ResilientStore, type CacheStore } from './store';
import { TEST_REGISTRY, fakeFetcher, holdReplies, makeReader, type Row } from './testing';

const A: Row[] = [{ id: 'a', name: 'A' }];
const B: Row[] = [{ id: 'b', name: 'B' }];

async function primed(table = 'things', scope = 'u1') {
  const ctx = makeReader();
  await ctx.reader.bindUser('u1');
  const f = fakeFetcher(A);
  const live = await ctx.reader.read<Row>(table, scope, f.fetcher);
  await live.done();
  f.state.calls = 0;
  return { ...ctx, f };
}

test('fresh data is returned from the cache with no request and refreshing false', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(59_000);
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  assert.deepEqual(live.get().data, A);
  assert.equal(live.get().refreshing, false);
  assert.equal(f.state.calls, 0);
});

test('stale data is returned at once with refreshing true, then replaced when the refresh lands', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(61_000);
  f.state.rows = B;
  const release = holdReplies(f.state);
  const seen: boolean[] = [];
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  live.subscribe((v) => seen.push(v.refreshing));
  assert.deepEqual(live.get().data, A, 'cached rows first');
  assert.equal(live.get().refreshing, true);
  release();
  const after = await live.done();
  assert.deepEqual(after.data, B);
  assert.equal(after.refreshing, false);
  assert.equal(f.state.calls, 1);
  assert.deepEqual(seen, [false]);
});

test('an empty cache reports empty and refreshing until the first refresh finishes', async () => {
  const { reader } = makeReader();
  await reader.bindUser('u1');
  const f = fakeFetcher(A);
  const release = holdReplies(f.state);
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  assert.deepEqual(live.get().data, []);
  assert.equal(live.get().refreshing, true);
  assert.equal(live.get().lastRefreshedAt, null);
  release();
  assert.deepEqual((await live.done()).data, A);
});

test('network-first falls back to the cached rows with an error and refreshing false', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(31_000); // still fresh (60 s), but network-first asks anyway once the interval has passed
  f.state.fail = 'shell.error.generic';
  const live = await reader.read<Row>('things', 'u1', f.fetcher, { mode: 'network-first' });
  const res = await live.done();
  assert.equal(f.state.calls, 1);
  assert.deepEqual(res.data, A);
  assert.equal(res.error, 'shell.error.generic');
  assert.equal(res.refreshing, false);
});

test('cache-only never calls the fetcher, however old the data', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(10_000_000);
  const live = await reader.read<Row>('things', 'u1', f.fetcher, { mode: 'cache-only' });
  assert.deepEqual(live.get().data, A);
  assert.equal(live.get().refreshing, false);
  assert.equal(f.state.calls, 0);
});

test("a table's default mode applies when the caller gives none", async () => {
  const { reader, clock } = makeReader();
  await reader.bindUser('u1');
  const f = fakeFetcher(A);
  await (await reader.read<Row>('quick', 'u1', f.fetcher)).done(); // quick is network-first
  assert.equal(f.state.calls, 1);
  clock.advance(1_500); // fresh by age (5 s), but the table's default asks again once its 1 s interval has passed
  await (await reader.read<Row>('quick', 'u1', f.fetcher)).done();
  assert.equal(f.state.calls, 2);
});

test('two simultaneous reads of one stale table make one request and share the result', async () => {
  const { reader } = makeReader();
  await reader.bindUser('u1');
  const f = fakeFetcher(A);
  const release = holdReplies(f.state);
  const [l1, l2] = await Promise.all([reader.read<Row>('things', 'u1', f.fetcher), reader.read<Row>('things', 'u1', f.fetcher)]);
  release();
  const [r1, r2] = await Promise.all([l1.done(), l2.done()]);
  assert.equal(f.state.calls, 1);
  assert.deepEqual(r1.data, A);
  assert.deepEqual(r2.data, A);
});

test('different scopes of one table never see each other', async () => {
  const { reader } = makeReader();
  await reader.bindUser('u1');
  const fa = fakeFetcher(A);
  const fb = fakeFetcher(B);
  await (await reader.read<Row>('notes', 'event-a', fa.fetcher)).done();
  const liveB = await reader.read<Row>('notes', 'event-b', fb.fetcher);
  assert.deepEqual(liveB.get().data, [], 'event B starts empty, not with event A rows');
  assert.deepEqual((await liveB.done()).data, B);
});

test('an unregistered table is refused, and so is a read before a user is bound', async () => {
  const { reader } = makeReader();
  await reader.bindUser('u1');
  await assert.rejects(reader.read('nope', 's', fakeFetcher().fetcher), /not a cacheable table/);
  const unbound = makeReader().reader;
  await assert.rejects(unbound.read('things', 's', fakeFetcher().fetcher), /bindUser/);
});

test('offline or expired: no request, offline true, cached rows still returned', async () => {
  const ctx = await primed();
  ctx.clock.advance(120_000);
  ctx.online.value = false;
  const live = await ctx.reader.read<Row>('things', 'u1', ctx.f.fetcher);
  assert.equal(ctx.f.state.calls, 0);
  assert.deepEqual(live.get().data, A);
  assert.equal(live.get().offline, true);
  assert.equal(live.get().refreshing, false);
});

test('empty cache offline: offline true and no request', async () => {
  const { reader, online } = makeReader();
  online.value = false;
  await reader.bindUser('u1');
  const f = fakeFetcher(A);
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  assert.equal(f.state.calls, 0);
  assert.equal(live.get().offline, true);
  assert.equal(live.get().lastRefreshedAt, null);
});

test('after reconnecting, a stale table refreshes', async () => {
  const ctx = await primed();
  ctx.clock.advance(120_000);
  ctx.online.value = false;
  await ctx.reader.read<Row>('things', 'u1', ctx.f.fetcher);
  ctx.online.value = true;
  const live = await ctx.reader.read<Row>('things', 'u1', ctx.f.fetcher);
  await live.done();
  assert.equal(ctx.f.state.calls, 1);
  assert.equal(live.get().offline, false);
});

// ------------------------------------------------------------------ minimum interval and manual refresh

test('a manual refresh 10 s after the last attempt is refused, with when it will be accepted', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(10_000);
  const res = await reader.refresh<Row>('things', 'u1', f.fetcher);
  assert.equal(f.state.calls, 0);
  assert.equal(res.nextRefreshAllowedAt, clock.now() + 20_000);
});

test('a manual refresh after the interval fetches', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(31_000);
  f.state.rows = B;
  const res = await reader.refresh<Row>('things', 'u1', f.fetcher);
  assert.equal(f.state.calls, 1);
  assert.deepEqual(res.data, B);
});

test('a failed attempt also blocks the next one inside the interval', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(31_000);
  f.state.throws = true;
  const failed = await reader.refresh<Row>('things', 'u1', f.fetcher);
  assert.equal(f.state.calls, 1);
  assert.equal(failed.error, 'shell.error.generic');
  clock.advance(5_000);
  await reader.refresh<Row>('things', 'u1', f.fetcher);
  assert.equal(f.state.calls, 1, 'no second request');
});

test('the interval survives a reload: it is stored, not only in memory', async () => {
  const { store, clock, f } = await primed();
  clock.advance(5_000);
  const fresh = new CachedReader({ store, registry: TEST_REGISTRY, clock, canFetch: () => true });
  await fresh.bindUser('u1');
  const res = await fresh.refresh<Row>('things', 'u1', f.fetcher);
  assert.equal(f.state.calls, 0);
  assert.ok(res.nextRefreshAllowedAt !== null);
});

test('a stale read inside the interval does not retry a failing server on every read', async () => {
  const { reader, clock, f } = await primed();
  clock.advance(70_000);
  f.state.fail = 'shell.error.generic';
  await (await reader.read<Row>('things', 'u1', f.fetcher)).done();
  await (await reader.read<Row>('things', 'u1', f.fetcher)).done();
  await (await reader.read<Row>('things', 'u1', f.fetcher)).done();
  assert.equal(f.state.calls, 1);
});

// ----------------------------------------------------------------------------- replace and failure

test('a refresh replaces the scope wholesale: a row deleted on the server disappears', async () => {
  const { reader, clock, f } = await primed();
  f.state.rows = [{ id: 'a', name: 'A' }, { id: 'c', name: 'C' }];
  clock.advance(61_000);
  await (await reader.read<Row>('things', 'u1', f.fetcher)).done();
  f.state.rows = [{ id: 'c', name: 'C' }];
  clock.advance(61_000);
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  assert.deepEqual((await live.done()).data, [{ id: 'c', name: 'C' }]);
});

test('a failed refresh keeps the rows and lastRefreshedAt, and reports the label key', async () => {
  const { reader, clock, f } = await primed();
  const before = (await reader.read<Row>('things', 'u1', f.fetcher)).get().lastRefreshedAt;
  clock.advance(61_000);
  f.state.fail = 'shell.error.not_allowed';
  const res = await (await reader.read<Row>('things', 'u1', f.fetcher)).done();
  assert.deepEqual(res.data, A);
  assert.equal(res.lastRefreshedAt, before);
  assert.equal(res.error, 'shell.error.not_allowed');
});

// ------------------------------------------------------------------ ownership, clearing, revocation

test('sign-out leaves no rows, no timestamps and no owner', async () => {
  const { reader, store } = await primed();
  await reader.clearAll();
  assert.deepEqual(await store.getRows('things', 'u1'), []);
  assert.equal(await store.getMeta('things', 'u1'), undefined);
  assert.equal(await store.getOwner(), null);
});

test('a request in flight at sign-out cannot write its rows afterwards', async () => {
  const { reader, store, clock, f } = await primed();
  clock.advance(61_000);
  const release = holdReplies(f.state);
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  await reader.clearAll();
  release();
  await live.done();
  assert.deepEqual(await store.getRows('things', 'u1'), []);
});

test("another user's cache is emptied before their first read and never returned", async () => {
  const { reader, store, online } = await primed();
  online.value = false;
  const other = new CachedReader({ store, registry: TEST_REGISTRY, canFetch: () => false });
  await other.bindUser('u2');
  const live = await other.read<Row>('things', 'u1', fakeFetcher().fetcher);
  assert.deepEqual(live.get().data, []);
  assert.equal(await store.getOwner(), 'u2');
  void reader;
});

test("an event that is no longer in the person's list loses all its cached data; other events keep theirs", async () => {
  const { reader, store, clock } = makeReader();
  await reader.bindUser('u1');
  const list = fakeFetcher([{ id: 'ev-a', name: 'A' }, { id: 'ev-b', name: 'B' }]);
  await (await reader.read<Row>('things', 'u1', list.fetcher)).done();
  await (await reader.read<Row>('notes', 'ev-a', fakeFetcher(A).fetcher)).done();
  await (await reader.read<Row>('notes', 'ev-b', fakeFetcher(B).fetcher)).done();

  list.state.rows = [{ id: 'ev-b', name: 'B' }]; // membership of A revoked
  clock.advance(61_000);
  await (await reader.read<Row>('things', 'u1', list.fetcher)).done();

  assert.deepEqual(await store.getRows('notes', 'ev-a'), []);
  assert.equal(await store.getMeta('notes', 'ev-a'), undefined);
  assert.deepEqual(await store.getRows('notes', 'ev-b'), B);
});

test('a failed or offline read never removes anything', async () => {
  const { reader, store, clock, online } = makeReader();
  await reader.bindUser('u1');
  const list = fakeFetcher([{ id: 'ev-a', name: 'A' }]);
  await (await reader.read<Row>('things', 'u1', list.fetcher)).done();
  await (await reader.read<Row>('notes', 'ev-a', fakeFetcher(A).fetcher)).done();
  clock.advance(61_000);
  list.state.fail = 'shell.error.generic';
  await (await reader.read<Row>('things', 'u1', list.fetcher)).done();
  online.value = false;
  clock.advance(61_000);
  await reader.read<Row>('things', 'u1', list.fetcher);
  assert.deepEqual(await store.getRows('notes', 'ev-a'), A);
});

// ---------------------------------------------------------------------------------- degraded mode

test('when IndexedDB cannot be used, reads still return network data', async () => {
  const broken: CacheStore = new Proxy({} as CacheStore, { get: () => () => Promise.reject(new Error('blocked')) });
  const resilient = new ResilientStore(broken);
  const { reader } = makeReader({ store: resilient });
  await reader.bindUser('u1');
  const f = fakeFetcher(A);
  const live = await reader.read<Row>('things', 'u1', f.fetcher);
  assert.deepEqual((await live.done()).data, A);
  assert.equal(resilient.degraded, true);
});
