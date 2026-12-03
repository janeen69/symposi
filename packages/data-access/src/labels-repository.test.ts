import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LabelsRepository } from './labels-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { op: 'select' | 'upsert' | 'delete'; table: string; filters: [string, unknown][]; columns?: string; order?: string; payload?: unknown; options?: unknown };

/** A chainable stand-in for supabase-js's query builder that records what was asked. */
function fakeClient(replies: { select?: Reply[]; upsert?: Reply; delete?: Reply }, throwOn?: 'select' | 'upsert' | 'delete') {
  const calls: Call[] = [];
  const selectReplies = [...(replies.select ?? [])];
  const client = {
    from(table: string) {
      const call: Call = { op: 'select', table, filters: [] };
      const builder: Record<string, unknown> = {
        select(columns?: string) { call.columns = columns; return builder; },
        upsert(payload: unknown, options: unknown) { call.op = 'upsert'; call.payload = payload; call.options = options; return builder; },
        delete() { call.op = 'delete'; return builder; },
        eq(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        order(col: string) { call.order = col; return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) {
          calls.push(call);
          if (throwOn === call.op) return reject(new TypeError('Failed to fetch'));
          const reply = call.op === 'select' ? selectReplies.shift() : replies[call.op];
          resolve(reply ?? { data: [], error: null });
        },
      };
      return builder;
    },
  };
  return { repo: new LabelsRepository(client as unknown as SupabaseClient), calls };
}

const dbRow = (key: string, value: string, event = 'e1') => ({ event_id: event, key, value });
const scope = { organisationId: 'o1', eventId: 'e1' };

// ------------------------------------------------------------------------- list

test('listOverrides reads one event ordered by key and maps to camelCase', async () => {
  const { repo, calls } = fakeClient({ select: [{ data: [dbRow('auth.error.generic', 'Oops')], error: null }] });
  assert.deepEqual(await repo.listOverrides('e1'), { ok: true, value: [{ eventId: 'e1', key: 'auth.error.generic', value: 'Oops' }] });
  assert.equal(calls.length, 1, 'one request');
  assert.deepEqual(calls[0].filters, [['event_id', 'e1']]);
  assert.equal(calls[0].order, 'key');
  assert.equal(calls[0].table, 'event_labels');
});

test('listOverrides: an empty set is a success, a denied or failed read is a label key', async () => {
  assert.deepEqual(await fakeClient({ select: [{ data: [], error: null }] }).repo.listOverrides('e1'), { ok: true, value: [] });
  assert.deepEqual(await fakeClient({ select: [{ error: { code: '42501' } }] }).repo.listOverrides('e1'), { ok: false, labelKey: 'labels.error.not_allowed' });
  assert.deepEqual(await fakeClient({ select: [{ error: { code: '08006', message: 'raw db text' } }] }).repo.listOverrides('e1'), { ok: false, labelKey: 'labels.error.generic' });
  assert.deepEqual(await fakeClient({}, 'select').repo.listOverrides('e1'), { ok: false, labelKey: 'labels.error.generic' }, 'a network failure does not throw');
});

// ------------------------------------------------------------------------- save

test('saveOverride upserts on (event_id, key) and returns the stored row', async () => {
  const { repo, calls } = fakeClient({ upsert: { data: [dbRow('auth.error.generic', 'Oops')], error: null } });
  assert.deepEqual(await repo.saveOverride(scope, 'auth.error.generic', 'Oops'), { ok: true, value: { eventId: 'e1', key: 'auth.error.generic', value: 'Oops' } });
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', key: 'auth.error.generic', value: 'Oops' });
  assert.deepEqual(calls[0].options, { onConflict: 'event_id,key' });
  assert.ok(!('updated_by' in (calls[0].payload as object)), 'the client never sends updated_by');
});

test('saveOverride validates against the registry and sends nothing when invalid', async () => {
  const cases: [string, string, string][] = [
    ['not.a.registered.key', 'x', 'labels.error.unknown_key'],
    ['auth.error.generic', '', 'labels.error.empty'],
    ['auth.error.generic', ' \n\t ', 'labels.error.empty'],
    ['auth.error.generic', 'x'.repeat(2001), 'labels.error.too_long'],
    ['auth.error.generic', 'bad\u0000char', 'labels.error.control_chars'],
  ];
  for (const [key, value, labelKey] of cases) {
    const { repo, calls } = fakeClient({ upsert: { data: [dbRow(key, value)], error: null } });
    assert.deepEqual(await repo.saveOverride(scope, key, value), { ok: false, labelKey }, `${key} / ${JSON.stringify(value.slice(0, 12))}`);
    assert.equal(calls.length, 0, 'nothing was sent to the database');
  }
});

test('saveOverride: a forbidden write, an empty reply and a failure map to label keys', async () => {
  assert.deepEqual(await fakeClient({ upsert: { error: { code: '42501' } } }).repo.saveOverride(scope, 'auth.error.generic', 'x'), { ok: false, labelKey: 'labels.error.not_allowed' });
  assert.deepEqual(await fakeClient({ upsert: { data: [], error: null } }).repo.saveOverride(scope, 'auth.error.generic', 'x'), { ok: false, labelKey: 'labels.error.not_allowed' }, 'no row back means it did not happen');
  assert.deepEqual(await fakeClient({ upsert: { error: { code: '23514' } } }).repo.saveOverride(scope, 'auth.error.generic', 'x'), { ok: false, labelKey: 'labels.error.generic' });
  assert.deepEqual(await fakeClient({}, 'upsert').repo.saveOverride(scope, 'auth.error.generic', 'x'), { ok: false, labelKey: 'labels.error.generic' });
});

// ------------------------------------------------------------------------- reset

test('resetOverride deletes by event and key and reports it was removed', async () => {
  const { repo, calls } = fakeClient({ delete: { data: [{ key: 'auth.error.generic' }], error: null } });
  assert.deepEqual(await repo.resetOverride('e1', 'auth.error.generic'), { ok: true, value: { removed: true } });
  assert.equal(calls[0].op, 'delete');
  assert.deepEqual(calls[0].filters, [['event_id', 'e1'], ['key', 'auth.error.generic']]);
  assert.equal(calls.length, 1, 'no re-read needed when a row was deleted');
});

test('resetOverride: zero rows deleted and the override still there means denied', async () => {
  const { repo, calls } = fakeClient({ delete: { data: [], error: null }, select: [{ data: [{ key: 'auth.error.generic' }], error: null }] });
  assert.deepEqual(await repo.resetOverride('e1', 'auth.error.generic'), { ok: false, labelKey: 'labels.error.not_allowed' });
  assert.equal(calls.length, 2, 'delete, then a re-read');
});

test('resetOverride: zero rows deleted and nothing there is a harmless no-op', async () => {
  const { repo } = fakeClient({ delete: { data: [], error: null }, select: [{ data: [], error: null }] });
  assert.deepEqual(await repo.resetOverride('e1', 'auth.error.generic'), { ok: true, value: { removed: false } });
});

test('resetOverride: errors and thrown failures become label keys', async () => {
  assert.deepEqual(await fakeClient({ delete: { error: { code: '42501' } } }).repo.resetOverride('e1', 'k'), { ok: false, labelKey: 'labels.error.not_allowed' });
  assert.deepEqual(await fakeClient({ delete: { error: { code: 'XX000' } } }).repo.resetOverride('e1', 'k'), { ok: false, labelKey: 'labels.error.generic' });
  assert.deepEqual(await fakeClient({ delete: { data: [], error: null }, select: [{ error: { code: '42501' } }] }).repo.resetOverride('e1', 'k'), { ok: false, labelKey: 'labels.error.not_allowed' });
  assert.deepEqual(await fakeClient({}, 'delete').repo.resetOverride('e1', 'k'), { ok: false, labelKey: 'labels.error.generic' });
});

test('no raw database text ever reaches the caller', async () => {
  const res = await fakeClient({ upsert: { error: { code: 'XX000', message: 'relation "event_labels" secret detail' } } }).repo.saveOverride(scope, 'auth.error.generic', 'x');
  assert.ok(!JSON.stringify(res).includes('secret detail'));
});
