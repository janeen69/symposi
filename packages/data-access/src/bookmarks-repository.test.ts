import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BookmarksRepository } from './bookmarks-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { op: 'select' | 'upsert' | 'delete'; table: string; filters: [string, unknown][]; payload?: unknown; options?: unknown };

function fakeClient(handler: (call: Call) => Reply) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { op: 'select', table, filters: [] };
      const builder: Record<string, unknown> = {
        select() { return builder; },
        upsert(payload: unknown, options: unknown) { call.op = 'upsert'; call.payload = payload; call.options = options; return builder; },
        delete() { call.op = 'delete'; return builder; },
        eq(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        order() { return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) {
          calls.push(call);
          try { resolve(handler(call)); } catch (e) { reject(e); }
        },
      };
      return builder;
    },
  };
  return { repo: new BookmarksRepository(client as unknown as SupabaseClient), calls };
}

const row = { organisation_id: 'o1', event_id: 'e1', session_id: 's1', created_at: '2027-01-01T00:00:00+00:00' };

test('list reads one event and maps rows, using the session id as the row id and a canonical time', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [row] }));
  const res = await repo.list('e1');
  assert.deepEqual(res, { ok: true, value: [{ id: 's1', organisationId: 'o1', eventId: 'e1', sessionId: 's1', createdAt: '2027-01-01T00:00:00.000Z' }] });
  assert.deepEqual(calls[0].filters, [['event_id', 'e1']]);
});

test('add upserts and ignores a duplicate; it sends only the scope and the session, never a user', async () => {
  const { repo, calls } = fakeClient(() => ({ data: null }));
  assert.deepEqual(await repo.add({ organisationId: 'o1', eventId: 'e1' }, 's1'), { ok: true, value: { sessionId: 's1' } });
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', session_id: 's1' });
  assert.deepEqual(calls[0].options, { onConflict: 'user_id,session_id', ignoreDuplicates: true });
});

test('remove deletes by session and succeeds when nothing matched', async () => {
  const { repo, calls } = fakeClient(() => ({ data: null }));
  assert.deepEqual(await repo.remove('s1'), { ok: true, value: { sessionId: 's1' } });
  assert.equal(calls[0].op, 'delete');
  assert.deepEqual(calls[0].filters, [['session_id', 's1']]);
});

test('empty ids send nothing', async () => {
  const { repo, calls } = fakeClient(() => ({}));
  assert.deepEqual(await repo.add({ organisationId: 'o', eventId: 'e' }, ''), { ok: false, labelKey: 'content.error.empty' });
  assert.deepEqual(await repo.remove(''), { ok: false, labelKey: 'content.error.empty' });
  assert.equal(calls.length, 0);
});

test('errors become label keys with no raw text; a network failure does not throw', async () => {
  const denied = fakeClient(() => ({ error: { code: '42501', message: 'secret' } }));
  assert.deepEqual(await denied.repo.add({ organisationId: 'o', eventId: 'e' }, 's'), { ok: false, labelKey: 'content.error.not_allowed' });
  const gone = fakeClient(() => ({ error: { code: '23503', message: 'fk' } }));
  assert.deepEqual(await gone.repo.add({ organisationId: 'o', eventId: 'e' }, 's'), { ok: false, labelKey: 'content.error.not_allowed' });
  const other = fakeClient(() => ({ error: { code: 'XX000', message: 'boom' } }));
  assert.deepEqual(await other.repo.list('e'), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await other.repo.remove('s'), { ok: false, labelKey: 'content.error.generic' });
  const thrown = fakeClient(() => { throw new Error('offline'); });
  assert.deepEqual(await thrown.repo.list('e'), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await thrown.repo.add({ organisationId: 'o', eventId: 'e' }, 's'), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await thrown.repo.remove('s'), { ok: false, labelKey: 'content.error.generic' });
});
