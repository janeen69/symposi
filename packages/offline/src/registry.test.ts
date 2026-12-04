import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TABLES, validateRegistry, type TableRegistry } from './registry';

test('every shipped table declares everything and is sound', () => {
  assert.deepEqual(validateRegistry(TABLES), []);
  for (const [name, t] of Object.entries(TABLES)) {
    for (const field of ['scope', 'staleMs', 'minRefreshMs', 'manualRefresh', 'mode']) assert.ok(field in t, `${name} lacks ${field}`);
    assert.ok(t.minRefreshMs <= t.staleMs, `${name}: interval above stale time`);
  }
});

test('an unsound entry is reported', () => {
  const bad = { a: { scope: 'user', staleMs: 1000, minRefreshMs: 5000, manualRefresh: true, mode: 'cache-first' } } as TableRegistry;
  assert.match(validateRegistry(bad).join(), /minRefreshMs must not exceed staleMs/);
  const noScope = { b: { scope: 'event', staleMs: 1000, minRefreshMs: 100, manualRefresh: false, mode: 'cache-first', listsEvents: true } } as TableRegistry;
  assert.match(validateRegistry(noScope).join(), /listsEvents needs the user scope/);
});
