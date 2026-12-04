import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CachedReader } from './reader';
import { TABLES } from './registry';
import { CacheDb, DexieStore } from './store';
import { FakeClock, fakeFetcher, freshStore, type Row } from './testing';

// The six schedule tables, run through the real registry (not the test one).
const CONTENT = ['tracks', 'rooms', 'sessionTypes', 'speakers', 'sessions', 'sessionSpeakers'] as const;
const rowsFor = (table: string, event: string): Row[] => [{ id: `${table}-${event}`, name: table }];

function setup() {
  const { store } = freshStore();
  const clock = new FakeClock();
  const reader = new CachedReader({ store, registry: TABLES, clock, canFetch: () => true });
  return { store, clock, reader };
}

async function fill(reader: CachedReader, events: string[]) {
  for (const e of events) for (const t of CONTENT) await (await reader.read<Row>(t, e, fakeFetcher(rowsFor(t, e)).fetcher)).done();
}

test('the six schedule tables are registered per event, with manual refresh and their own timing', () => {
  for (const t of CONTENT) {
    assert.equal(TABLES[t].scope, 'event', t);
    assert.equal(TABLES[t].manualRefresh, true, t);
    assert.equal(TABLES[t].mode, 'cache-first', t);
    assert.equal(TABLES[t].staleMs, 10 * 60_000, t);
    assert.equal(TABLES[t].minRefreshMs, 30_000, t);
  }
});

test('schedule rows of an event that leave the refreshed event list are removed from all six tables', async () => {
  const { reader, store, clock } = setup();
  await reader.bindUser('u1');
  const list = fakeFetcher([{ id: 'ev-a', name: 'A' }, { id: 'ev-b', name: 'B' }]);
  await (await reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  await fill(reader, ['ev-a', 'ev-b']);

  list.state.rows = [{ id: 'ev-b', name: 'B' }]; // membership of A revoked
  clock.advance(11 * 60_000);
  await (await reader.read<Row>('myEvents', 'u1', list.fetcher)).done();

  for (const t of CONTENT) {
    assert.deepEqual(await store.getRows(t, 'ev-a'), [], `${t} of the removed event`);
    assert.equal(await store.getMeta(t, 'ev-a'), undefined, `${t} timestamp of the removed event`);
    assert.deepEqual(await store.getRows(t, 'ev-b'), rowsFor(t, 'ev-b'), `${t} of the kept event`);
  }
});

test('sign-out empties the schedule tables', async () => {
  const { reader, store } = setup();
  await reader.bindUser('u1');
  await fill(reader, ['ev-a']);
  await reader.clearAll();
  for (const t of CONTENT) assert.deepEqual(await store.getRows(t, 'ev-a'), [], t);
});

test("a different user's schedule is emptied before their first read", async () => {
  const { reader, store } = setup();
  await reader.bindUser('u1');
  await fill(reader, ['ev-a']);
  const other = new CachedReader({ store, registry: TABLES, canFetch: () => false });
  await other.bindUser('u2');
  for (const t of CONTENT) assert.deepEqual((await other.read<Row>(t, 'ev-a', fakeFetcher().fetcher)).get().data, [], t);
});

test('a refresh replaces a table wholesale: an unpublished row is gone', async () => {
  const { reader, store, clock } = setup();
  await reader.bindUser('u1');
  const f = fakeFetcher([{ id: 's1', name: 'Keynote' }, { id: 's2', name: 'Secret' }]);
  await (await reader.read<Row>('sessions', 'ev-a', f.fetcher)).done();
  f.state.rows = [{ id: 's1', name: 'Keynote' }];
  clock.advance(11 * 60_000);
  await (await reader.read<Row>('sessions', 'ev-a', f.fetcher)).done();
  assert.deepEqual(await store.getRows('sessions', 'ev-a'), [{ id: 's1', name: 'Keynote' }]);
});

test('a database created before the schedule tables existed opens unchanged and serves them', async () => {
  const name = `before-schedule-${Math.random()}`;
  const before = new DexieStore(new CacheDb(name));
  await before.replace({ table: 'labels', scopeId: 'ev-a', rows: [{ id: 'k' }], meta: { table: 'labels', scopeId: 'ev-a', lastRefreshedAt: 1, lastAttemptedAt: 1, lastError: null } });
  const db = new CacheDb(name);
  assert.equal(db.verno, 2, 'the outbox (version 2) is the only schema change since');
  const reader = new CachedReader({ store: new DexieStore(db), registry: TABLES, clock: new FakeClock(), canFetch: () => true });
  await reader.bindUser('u1');
  const f = fakeFetcher([{ id: 's1', name: 'Keynote' }]);
  const live = await reader.read<Row>('sessions', 'ev-a', f.fetcher);
  assert.deepEqual((await live.done()).data, [{ id: 's1', name: 'Keynote' }]);
});
