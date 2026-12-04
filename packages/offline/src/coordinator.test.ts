import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RefreshCoordinator } from './coordinator';
import { fakeFetcher, makeReader, type Row } from './testing';

const rows: Row[] = [{ id: 'a', name: 'A' }];

function triggers() {
  const fg: (() => void)[] = [];
  const on: (() => void)[] = [];
  return {
    t: { onForeground: (cb: () => void) => (fg.push(cb), () => fg.splice(fg.indexOf(cb), 1)), onOnline: (cb: () => void) => (on.push(cb), () => on.splice(on.indexOf(cb), 1)) },
    foreground: () => fg.forEach((f) => f()),
    online: () => on.forEach((f) => f()),
    count: () => fg.length + on.length,
  };
}

async function setup() {
  const ctx = makeReader();
  await ctx.reader.bindUser('u1');
  const stale = fakeFetcher(rows);
  const fresh = fakeFetcher(rows);
  const l1 = await ctx.reader.read<Row>('things', 'u1', stale.fetcher);
  const l2 = await ctx.reader.read<Row>('notes', 'e1', fresh.fetcher);
  await Promise.all([l1.done(), l2.done()]);
  l1.subscribe(() => undefined);
  l2.subscribe(() => undefined);
  stale.state.calls = fresh.state.calls = 0;
  return { ...ctx, stale, fresh };
}

test('on reconnect only the stale table in use refreshes, once', async () => {
  const { reader, clock, stale, fresh } = await setup();
  const tr = triggers();
  new RefreshCoordinator(reader, tr.t).start();
  clock.advance(61_000); // things (60 s) is stale; notes (120 s) is not
  tr.online();
  await reader.refreshStale();
  assert.equal(stale.state.calls, 1);
  assert.equal(fresh.state.calls, 0);
});

test('foreground does the same, and the minimum interval still holds', async () => {
  const { reader, clock, stale } = await setup();
  const tr = triggers();
  new RefreshCoordinator(reader, tr.t).start();
  clock.advance(61_000);
  stale.state.fail = 'shell.error.generic';
  await reader.refreshStale();
  tr.foreground();
  await reader.refreshStale();
  assert.equal(stale.state.calls, 1, 'second trigger is inside the interval');
});

test('a table nobody is subscribed to is left alone, and stop() removes the listeners', async () => {
  const ctx = makeReader();
  await ctx.reader.bindUser('u1');
  const f = fakeFetcher(rows);
  await (await ctx.reader.read<Row>('things', 'u1', f.fetcher)).done();
  f.state.calls = 0;
  ctx.clock.advance(61_000);
  await ctx.reader.refreshStale();
  assert.equal(f.state.calls, 0);
  const tr = triggers();
  const c = new RefreshCoordinator(ctx.reader, tr.t);
  c.start();
  assert.equal(tr.count(), 2);
  c.stop();
  assert.equal(tr.count(), 0);
});
