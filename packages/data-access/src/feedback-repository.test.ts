import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FeedbackRepository } from './feedback-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { op: 'select' | 'upsert' | 'rpc'; table: string; filters: [string, unknown][]; payload?: unknown; options?: unknown; select?: string };

function fakeClient(handler: (call: Call) => Reply, userId: string | null = 'u1') {
  const calls: Call[] = [];
  const run = (call: Call) => new Promise<Reply>((resolve, reject) => { calls.push(call); try { resolve(handler(call)); } catch (e) { reject(e); } });
  const client = {
    auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) },
    rpc: (fn: string, args: unknown) => run({ op: 'rpc', table: fn, filters: [], payload: args }),
    from(table: string) {
      const call: Call = { op: 'select', table, filters: [] };
      const builder: Record<string, unknown> = {
        select(cols?: string) { if (cols) call.select = cols; return builder; },
        upsert(payload: unknown, options: unknown) { call.op = 'upsert'; call.payload = payload; call.options = options; return builder; },
        eq(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        in(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        order() { return builder; },
        single() { return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) { run(call).then(resolve, reject); },
      };
      return builder;
    },
  };
  return { repo: new FeedbackRepository(client as unknown as SupabaseClient), calls };
}

const row = { organisation_id: 'o1', event_id: 'e1', session_id: 's1', rating: 4, comment: 'Good', submitted_at: '2027-01-01T09:30:00+00:00', created_at: '2027-01-01T12:00:00+00:00', updated_at: '2027-01-01T12:00:00+00:00' };
const input = { organisationId: 'o1', eventId: 'e1', sessionId: 's1', rating: 4, comment: 'Good', submittedAt: '2027-01-01T09:30:00.000Z' };

test('listOwn reads one event for the caller only and maps rows to the session id and canonical times', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [row] }));
  const res = await repo.listOwn('e1');
  assert.deepEqual(res, { ok: true, value: [{ id: 's1', organisationId: 'o1', eventId: 'e1', sessionId: 's1', rating: 4, comment: 'Good', submittedAt: '2027-01-01T09:30:00.000Z', createdAt: '2027-01-01T12:00:00.000Z', updatedAt: '2027-01-01T12:00:00.000Z' }] });
  assert.deepEqual(calls[0].filters, [['event_id', 'e1'], ['user_id', 'u1']]);
});

test('listOwn without a session is refused and asks nothing', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [] }), null);
  assert.deepEqual(await repo.listOwn('e1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.equal(calls.length, 0);
});

test('listOwn reports a database failure by label key', async () => {
  assert.deepEqual(await fakeClient(() => ({ error: { code: '42501', message: 'raw' } })).repo.listOwn('e1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => { throw new Error('offline'); }).repo.listOwn('e1'), { ok: false, labelKey: 'content.error.generic' });
});

test('submit upserts on the natural key with the scope, rating, comment and device time, never a user or server times', async () => {
  const { repo, calls } = fakeClient(() => ({ data: row }));
  const res = await repo.submit(input);
  assert.equal(res.ok && res.value.rating, 4);
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', session_id: 's1', rating: 4, comment: 'Good', submitted_at: '2027-01-01T09:30:00.000Z' });
  assert.deepEqual(calls[0].options, { onConflict: 'user_id,session_id' });
});

test('submit sends a missing comment as null and leaves submitted_at to the database when none is given', async () => {
  const { repo, calls } = fakeClient(() => ({ data: { ...row, comment: null } }));
  const res = await repo.submit({ organisationId: 'o1', eventId: 'e1', sessionId: 's1', rating: 3 });
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', session_id: 's1', rating: 3, comment: null });
  assert.equal(res.ok && res.value.comment, null);
});

test('submit makes no request for bad input', async () => {
  const { repo, calls } = fakeClient(() => ({ data: row }));
  assert.deepEqual(await repo.submit({ ...input, rating: 0 }), { ok: false, labelKey: 'feedback.error.rating_required' });
  assert.deepEqual(await repo.submit({ ...input, rating: 6 }), { ok: false, labelKey: 'feedback.error.rating_required' });
  assert.deepEqual(await repo.submit({ ...input, comment: '   ' }), { ok: false, labelKey: 'content.error.empty' });
  assert.deepEqual(await repo.submit({ ...input, comment: 'x'.repeat(2001) }), { ok: false, labelKey: 'feedback.error.comment_too_long' });
  assert.deepEqual(await repo.submit({ ...input, sessionId: '' }), { ok: false, labelKey: 'content.error.empty' });
  assert.equal(calls.length, 0);
});

test('submit maps a refusal to feedback.error.not_sent and anything else to generic, never raw text', async () => {
  assert.deepEqual(await fakeClient(() => ({ error: { code: '42501', message: 'new row violates row-level security' } })).repo.submit(input), { ok: false, labelKey: 'feedback.error.not_sent' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '23503', message: 'fk' } })).repo.submit(input), { ok: false, labelKey: 'feedback.error.not_sent' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '500', message: 'boom' } })).repo.submit(input), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await fakeClient(() => { throw new Error('offline'); }).repo.submit(input), { ok: false, labelKey: 'content.error.generic' });
});

test('summary reads the view for one event and converts the numbers', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ session_id: 's1', feedback_count: 3, average_rating: '4.00' }] }));
  assert.deepEqual(await repo.summary('e1'), { ok: true, value: [{ sessionId: 's1', count: 3, average: 4 }] });
  assert.equal(calls[0].table, 'session_feedback_summary');
  assert.deepEqual(calls[0].filters, [['event_id', 'e1']]);
});

test('listForSession adds each author name from profiles; an unreadable name is null, not an error', async () => {
  const { repo, calls } = fakeClient((c) => c.table === 'profiles'
    ? { data: [{ user_id: 'u1', display_name: ' Alice ' }, { user_id: 'u3', display_name: '  ' }] }
    : { data: [{ ...row, user_id: 'u1' }, { ...row, user_id: 'u2' }, { ...row, user_id: 'u3' }] });
  const res = await repo.listForSession('e1', 's1');
  assert.ok(res.ok);
  assert.deepEqual(res.value.map((e) => [e.userId, e.authorName]), [['u1', 'Alice'], ['u2', null], ['u3', null]]);
  assert.deepEqual(calls[0].filters, [['event_id', 'e1'], ['session_id', 's1']]);
  assert.deepEqual(calls[1].filters, [['user_id', ['u1', 'u2', 'u3']]]);
});

test('listForSession still works when the names cannot be read, and asks for none when there are no entries', async () => {
  const failing = fakeClient((c) => { if (c.table === 'profiles') throw new Error('x'); return { data: [{ ...row, user_id: 'u1' }] }; });
  const res = await failing.repo.listForSession('e1', 's1');
  assert.ok(res.ok && res.value[0].authorName === null);
  const empty = fakeClient(() => ({ data: [] }));
  assert.deepEqual(await empty.repo.listForSession('e1', 's1'), { ok: true, value: [] });
  assert.equal(empty.calls.length, 1);
});

test('regenerateCode calls the function and returns the new code; a refusal is not allowed', async () => {
  const { repo, calls } = fakeClient(() => ({ data: 'K7M2P' }));
  assert.deepEqual(await repo.regenerateCode('s1'), { ok: true, value: { feedbackCode: 'K7M2P' } });
  assert.deepEqual(calls[0], { op: 'rpc', table: 'regenerate_feedback_code', filters: [], payload: { p_session_id: 's1' } });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '42501' } })).repo.regenerateCode('s1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => ({ data: null })).repo.regenerateCode('s1'), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await fakeClient(() => ({ data: 'x' })).repo.regenerateCode(''), { ok: false, labelKey: 'content.error.empty' });
});
