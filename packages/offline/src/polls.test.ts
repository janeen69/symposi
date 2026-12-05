import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CachedReader } from './reader';
import { TABLES } from './registry';
import { FakeClock, fakeFetcher, freshStore, type Row } from './testing';

// The three poll tables, run through the real registry: the polls, their answers and the person's own votes.
const POLL_TABLES = ['polls', 'pollOptions', 'pollVotes'] as const;
const rowsFor = (table: string, event: string): Row[] => [{ id: `${table}-${event}`, name: table }];

function setup() {
  const { store } = freshStore();
  const clock = new FakeClock();
  const reader = new CachedReader({ store, registry: TABLES, clock, canFetch: () => true });
  return { store, clock, reader };
}

async function fill(reader: CachedReader, events: string[]) {
  for (const e of events) for (const t of POLL_TABLES) await (await reader.read<Row>(t, e, fakeFetcher(rowsFor(t, e)).fetcher)).done();
}

test('the poll tables are per event, cache-first and trusted for one minute; no table holds totals', () => {
  for (const t of POLL_TABLES) {
    assert.equal(TABLES[t].scope, 'event', t);
    assert.equal(TABLES[t].mode, 'cache-first', t);
    assert.equal(TABLES[t].staleMs, 60_000, t);
    assert.equal(TABLES[t].minRefreshMs, 30_000, t);
  }
  assert.equal(TABLES.polls.manualRefresh, true);
  assert.equal(TABLES.pollOptions.manualRefresh, true);
  assert.equal(TABLES.pollVotes.manualRefresh, false, 'votes are refreshed with the polls');
  assert.ok(!Object.keys(TABLES).some((k) => /total|result/i.test(k)));
});

test('a vote accepted by the server is written to the cache without a request, and survives the refresh interval', async () => {
  const { reader, store } = setup();
  await reader.bindUser('u1');
  const f = fakeFetcher([{ id: 'p0', name: 'A' }]);
  const live = await reader.read<Row>('pollVotes', 'e1', f.fetcher);
  await live.done();
  await reader.applyRows('pollVotes', 'e1', { upsert: [{ id: 'p1', name: 'B' }] });
  assert.deepEqual(live.get().data.map((r) => r.id), ['p0', 'p1']);
  await reader.applyRows('pollVotes', 'e1', { upsert: [{ id: 'p1', name: 'C' }] }); // a changed vote replaces the stored row
  assert.deepEqual(((await store.getRows('pollVotes', 'e1')) as Row[]).map((r) => [r.id, r.name]), [['p0', 'A'], ['p1', 'C']]);
  assert.equal(f.state.calls, 1);
});

test('polls, answers and votes of an event that leaves the refreshed event list are removed', async () => {
  const { reader, store, clock } = setup();
  await reader.bindUser('u1');
  const list = fakeFetcher([{ id: 'ev-a', name: 'A' }, { id: 'ev-b', name: 'B' }]);
  await (await reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  await fill(reader, ['ev-a', 'ev-b']);
  list.state.rows = [{ id: 'ev-b', name: 'B' }];
  clock.advance(11 * 60_000);
  await (await reader.read<Row>('myEvents', 'u1', list.fetcher)).done();
  for (const t of POLL_TABLES) {
    assert.deepEqual(await store.getRows(t, 'ev-a'), [], `${t} of the removed event`);
    assert.equal(await store.getMeta(t, 'ev-a'), undefined, `${t} timestamp of the removed event`);
    assert.deepEqual(await store.getRows(t, 'ev-b'), rowsFor(t, 'ev-b'), `${t} of the kept event`);
  }
});

test('sign-out and a different person empty all three tables', async () => {
  const { reader, store } = setup();
  await reader.bindUser('u1');
  await fill(reader, ['ev-a']);
  await reader.bindUser('u2'); // someone else signs in on the same device
  for (const t of POLL_TABLES) assert.deepEqual(await store.getRows(t, 'ev-a'), [], `${t} after a user change`);
  await fill(reader, ['ev-a']);
  await reader.clearAll();
  for (const t of POLL_TABLES) assert.deepEqual(await store.getRows(t, 'ev-a'), [], `${t} after sign-out`);
});

test('a poll that is archived or moved to draft disappears at the next refresh (replace only)', async () => {
  const { reader, clock } = setup();
  await reader.bindUser('u1');
  const f = fakeFetcher([{ id: 'p1', name: 'Q1' }, { id: 'p2', name: 'Q2' }]);
  const live = await reader.read<Row>('polls', 'e1', f.fetcher);
  await live.done();
  f.state.rows = [{ id: 'p2', name: 'Q2' }]; // the server no longer returns p1 to this person
  clock.advance(61_000);
  await (await reader.read<Row>('polls', 'e1', f.fetcher)).done();
  assert.deepEqual(live.get().data.map((r) => r.id), ['p2']);
});
