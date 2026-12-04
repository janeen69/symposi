import 'fake-indexeddb/auto'; // must load before Dexie so it finds an IndexedDB
import assert from 'node:assert/strict';
import { test } from 'node:test';
import Dexie from 'dexie';
import { CacheDb, DexieStore, MemoryStore, ResilientStore, type CacheStore, type MetaRecord } from './store';
import { freshStore } from './testing';

const meta = (table: string, scopeId: string, at = 1): MetaRecord => ({ table, scopeId, lastRefreshedAt: at, lastAttemptedAt: at, lastError: null });

for (const [name, make] of [['dexie', () => freshStore().store as CacheStore], ['memory', () => new MemoryStore() as CacheStore]] as const) {
  test(`${name}: replace swaps the scope's rows wholesale, keeps order, and leaves other scopes alone`, async () => {
    const s = make();
    await s.replace({ table: 't', scopeId: 'a', rows: [{ id: '2' }, { id: '1' }], meta: meta('t', 'a') });
    await s.replace({ table: 't', scopeId: 'b', rows: [{ id: 'x' }], meta: meta('t', 'b') });
    assert.deepEqual(await s.getRows('t', 'a'), [{ id: '2' }, { id: '1' }]);
    await s.replace({ table: 't', scopeId: 'a', rows: [{ id: '3' }], meta: meta('t', 'a', 2) });
    assert.deepEqual(await s.getRows('t', 'a'), [{ id: '3' }]);
    assert.deepEqual(await s.getRows('t', 'b'), [{ id: 'x' }]);
    assert.equal((await s.getMeta('t', 'a'))?.lastRefreshedAt, 2);
    assert.deepEqual((await s.listScopes('t')).sort(), ['a', 'b']);
  });

  test(`${name}: removeScopes and clearAll remove rows, meta and owner`, async () => {
    const s = make();
    await s.setOwner('u1');
    await s.replace({ table: 't', scopeId: 'a', rows: [{ id: '1' }], meta: meta('t', 'a') });
    await s.replace({ table: 't', scopeId: 'b', rows: [{ id: '2' }], meta: meta('t', 'b') });
    await s.removeScopes('t', ['a']);
    assert.deepEqual(await s.getRows('t', 'a'), []);
    assert.equal(await s.getMeta('t', 'a'), undefined);
    assert.deepEqual(await s.getRows('t', 'b'), [{ id: '2' }]);
    await s.clearAll();
    assert.deepEqual(await s.getRows('t', 'b'), []);
    assert.equal(await s.getMeta('t', 'b'), undefined);
    assert.equal(await s.getOwner(), null);
  });
}

test('dexie: a failed replace changes nothing (the transaction rolls back)', async () => {
  const { store, db } = freshStore();
  await store.replace({ table: 't', scopeId: 'a', rows: [{ id: '1' }], meta: meta('t', 'a') });
  // Two rows with the same id inside one write: the second bulkPut is fine, so force a failure with a bad meta key instead.
  const original = db.meta.put.bind(db.meta);
  db.meta.put = (() => Promise.reject(new Error("disk full"))) as unknown as typeof db.meta.put;
  await assert.rejects(store.replace({ table: 't', scopeId: 'a', rows: [{ id: '2' }], meta: meta('t', 'a', 9) }));
  db.meta.put = original;
  assert.deepEqual(await store.getRows('t', 'a'), [{ id: '1' }]);
  assert.equal((await store.getMeta('t', 'a'))?.lastRefreshedAt, 1);
});

test('dexie: data written by version 1 is still readable after the database is reopened', async () => {
  const name = `reopen-${Math.random()}`;
  const first = new DexieStore(new CacheDb(name));
  await first.replace({ table: 't', scopeId: 'a', rows: [{ id: '1' }], meta: meta('t', 'a') });
  const again = new DexieStore(new CacheDb(name)); // a new page load; a later version would add an upgrade step here
  assert.deepEqual(await again.getRows('t', 'a'), [{ id: '1' }]);
});

test('resilient: a store that throws is replaced by the memory fallback for good', async () => {
  const broken: CacheStore = new Proxy({} as CacheStore, { get: () => () => Promise.reject(new Error('IndexedDB blocked')) });
  const s = new ResilientStore(broken);
  await s.replace({ table: 't', scopeId: 'a', rows: [{ id: '1' }], meta: meta('t', 'a') });
  assert.equal(s.degraded, true);
  assert.deepEqual(await s.getRows('t', 'a'), [{ id: '1' }]);
});

test('dexie: version 1 data survives a simulated schema bump to version 2', async () => {
  const name = `bump-${Math.random()}`;
  const v1 = new DexieStore(new CacheDb(name));
  await v1.replace({ table: 't', scopeId: 'a', rows: [{ id: '1' }], meta: meta('t', 'a') });
  v1['db'].close();
  // What a later release does: keep version 1 exactly as shipped, add version 2 with an upgrade step.
  const v2 = new Dexie(name);
  v2.version(1).stores({ rows: '[table+scopeId+id], [table+scopeId]', meta: '[table+scopeId], table', owner: 'key' });
  let upgraded = false;
  v2.version(2).stores({ rows: '[table+scopeId+id], [table+scopeId]', meta: '[table+scopeId], table', owner: 'key', extra: 'id' }).upgrade(() => { upgraded = true; });
  await v2.open();
  assert.equal(upgraded, true);
  assert.equal(await v2.table('rows').count(), 1);
  v2.close();
});
