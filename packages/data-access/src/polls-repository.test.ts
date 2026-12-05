import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PollsRepository, type PollInput } from './polls-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { op: 'select' | 'insert' | 'update' | 'delete' | 'rpc'; table: string; filters: [string, unknown][]; payload?: unknown };

function fakeClient(handler: (call: Call) => Reply, userId: string | null = 'u1') {
  const calls: Call[] = [];
  const run = (call: Call) => new Promise<Reply>((resolve, reject) => { calls.push({ ...call, filters: [...call.filters] }); try { resolve(handler(call)); } catch (e) { reject(e); } });
  const client = {
    auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) },
    rpc: (fn: string, args: unknown) => run({ op: 'rpc', table: fn, filters: [], payload: args }),
    from(table: string) {
      const call: Call = { op: 'select', table, filters: [] };
      const builder: Record<string, unknown> = {
        select() { return builder; },
        insert(payload: unknown) { call.op = 'insert'; call.payload = payload; return builder; },
        update(payload: unknown) { call.op = 'update'; call.payload = payload; return builder; },
        delete() { call.op = 'delete'; return builder; },
        eq(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        order() { return builder; },
        single() { return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) { run(call).then(resolve, reject); },
      };
      return builder;
    },
  };
  return { repo: new PollsRepository(client as unknown as SupabaseClient), calls };
}

const pollRow = {
  id: 'p1', organisation_id: 'o1', event_id: 'e1', session_id: null, question: 'Which?', status: 'published', start_at: null, end_at: '2027-05-03T09:00:00+00:00',
  published_at: '2027-05-01T09:00:00+00:00', allow_vote_change: true, results_visibility: 'after_vote', created_at: '2027-05-01T08:00:00+00:00', updated_at: '2027-05-01T08:00:00+00:00',
};
const input: PollInput = { question: ' Which? ', sessionId: null, startAt: null, endAt: null, allowVoteChange: false, resultsVisibility: 'never' };
const scope = { organisationId: 'o1', eventId: 'e1' };

test('list maps rows to polls with canonical times', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [pollRow] }));
  const res = await repo.list('e1');
  assert.deepEqual(res, { ok: true, value: [{ id: 'p1', organisationId: 'o1', eventId: 'e1', sessionId: null, question: 'Which?', status: 'published', startAt: null, endAt: '2027-05-03T09:00:00.000Z', publishedAt: '2027-05-01T09:00:00.000Z', allowVoteChange: true, resultsVisibility: 'after_vote', createdAt: '2027-05-01T08:00:00.000Z', updatedAt: '2027-05-01T08:00:00.000Z' }] });
  assert.deepEqual(calls[0].filters, [['event_id', 'e1']]);
});

test('reads report failures by label key, and a network failure as needing a connection', async () => {
  assert.deepEqual(await fakeClient(() => ({ error: { code: '42501', message: 'raw' } })).repo.list('e1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: 'XX000', message: 'raw' } })).repo.listOptions('e1'), { ok: false, labelKey: 'polls.error.load' });
  assert.deepEqual(await fakeClient(() => ({ error: { message: 'TypeError: Failed to fetch' } })).repo.list('e1'), { ok: false, labelKey: 'polls.needs_connection' });
  assert.deepEqual(await fakeClient(() => { throw new Error('offline'); }).repo.listOwnVotes('e1'), { ok: false, labelKey: 'polls.needs_connection' });
});

test('listOptions reads one event in order', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ id: 'a1', organisation_id: 'o1', event_id: 'e1', poll_id: 'p1', label: 'A', sort_order: 0 }] }));
  assert.deepEqual(await repo.listOptions('e1'), { ok: true, value: [{ id: 'a1', organisationId: 'o1', eventId: 'e1', pollId: 'p1', label: 'A', sortOrder: 0 }] });
  assert.deepEqual(calls[0].filters, [['event_id', 'e1']]);
});

test('listOwnVotes filters by the caller and keys each vote by its poll', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ organisation_id: 'o1', event_id: 'e1', poll_id: 'p1', option_id: 'a1', created_at: '2027-05-01T10:00:00+00:00', updated_at: '2027-05-01T10:00:00+00:00' }] }));
  const res = await repo.listOwnVotes('e1');
  assert.deepEqual(res, { ok: true, value: [{ id: 'p1', organisationId: 'o1', eventId: 'e1', pollId: 'p1', optionId: 'a1', createdAt: '2027-05-01T10:00:00.000Z', updatedAt: '2027-05-01T10:00:00.000Z' }] });
  assert.deepEqual(calls[0].filters, [['event_id', 'e1'], ['user_id', 'u1']]);
  assert.deepEqual(await fakeClient(() => ({ data: [] }), null).repo.listOwnVotes('e1'), { ok: false, labelKey: 'content.error.not_allowed' });
});

test('vote calls the voting function and returns the stored vote', async () => {
  const { repo, calls } = fakeClient(() => ({ data: { organisation_id: 'o1', event_id: 'e1', poll_id: 'p1', option_id: 'a1', created_at: '2027-05-01T10:00:00+00:00', updated_at: '2027-05-01T10:00:00+00:00' } }));
  const res = await repo.vote('p1', 'a1');
  assert.equal(res.ok && res.value.optionId, 'a1');
  assert.deepEqual(calls[0], { op: 'rpc', table: 'cast_poll_vote', filters: [], payload: { p_poll: 'p1', p_option: 'a1' } });
});

test('each refusal of a vote has its own label key; raw text never reaches the caller', async () => {
  const cases: [string, string][] = [
    ['poll_not_open', 'polls.error.not_open'], ['poll_closed', 'polls.error.closed'], ['poll_already_voted', 'polls.error.already_voted'],
    ['poll_not_found', 'polls.error.not_found'], ['poll_bad_option', 'polls.error.not_counted'],
  ];
  for (const [message, labelKey] of cases) assert.deepEqual(await fakeClient(() => ({ error: { code: 'P0001', message } })).repo.vote('p1', 'a1'), { ok: false, labelKey });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '42P01', message: 'relation "x" does not exist' } })).repo.vote('p1', 'a1'), { ok: false, labelKey: 'polls.error.not_counted' });
});

test('a vote that cannot reach the server needs a connection and sends nothing twice', async () => {
  const thrown = fakeClient(() => { throw new Error('offline'); });
  assert.deepEqual(await thrown.repo.vote('p1', 'a1'), { ok: false, labelKey: 'polls.needs_connection' });
  assert.equal(thrown.calls.length, 1);
  assert.deepEqual(await fakeClient(() => ({ error: { message: 'TypeError: NetworkError when attempting to fetch resource.' } })).repo.vote('p1', 'a1'), { ok: false, labelKey: 'polls.needs_connection' });
  const none = fakeClient(() => ({ data: null }));
  assert.deepEqual(await none.repo.vote('', 'a1'), { ok: false, labelKey: 'content.error.empty' });
  assert.equal(none.calls.length, 0);
});

test('results returns counts per answer and maps the hidden refusal', async () => {
  const { repo } = fakeClient(() => ({ data: [{ option_id: 'a1', votes: 2 }, { option_id: 'a2', votes: '0' }] }));
  assert.deepEqual(await repo.results('p1'), { ok: true, value: [{ optionId: 'a1', votes: 2 }, { optionId: 'a2', votes: 0 }] });
  assert.deepEqual(await fakeClient(() => ({ error: { code: 'P0001', message: 'poll_results_hidden' } })).repo.results('p1'), { ok: false, labelKey: 'polls.error.results_hidden' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: 'P0001', message: 'poll_not_found' } })).repo.results('p1'), { ok: false, labelKey: 'polls.error.not_found' });
});

test('create checks the input first, then saves the poll and its answers in order', async () => {
  const bad = fakeClient(() => ({ data: pollRow }));
  assert.deepEqual(await bad.repo.create(scope, { ...input, question: ' ' }, ['A', 'B']), { ok: false, labelKey: 'polls.manage.error.question_required' });
  assert.deepEqual(await bad.repo.create(scope, input, ['A']), { ok: false, labelKey: 'polls.manage.error.options_min' });
  assert.equal(bad.calls.length, 0, 'nothing is sent for invalid input');

  const { repo, calls } = fakeClient((c) => (c.table === 'polls' && c.op === 'insert' ? { data: pollRow } : { data: [{ id: 'a1', organisation_id: 'o1', event_id: 'e1', poll_id: 'p1', label: 'A', sort_order: 0 }] }));
  const res = await repo.create(scope, input, [' A ', 'B']);
  assert.equal(res.ok && res.value.id, 'p1');
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', question: 'Which?', session_id: null, start_at: null, end_at: null, allow_vote_change: false, results_visibility: 'never' });
  assert.deepEqual(calls.map((c) => `${c.op} ${c.table}`), ['insert polls', 'delete poll_options', 'insert poll_options']);
  assert.deepEqual(calls[2].payload, [
    { organisation_id: 'o1', event_id: 'e1', poll_id: 'p1', label: 'A', sort_order: 0 },
    { organisation_id: 'o1', event_id: 'e1', poll_id: 'p1', label: 'B', sort_order: 1 },
  ]);
});

test('create removes the new poll again when its answers cannot be saved', async () => {
  const { repo, calls } = fakeClient((c) => (c.table === 'poll_options' && c.op === 'insert' ? { error: { code: '42501', message: 'raw' } } : { data: pollRow }));
  assert.deepEqual(await repo.create(scope, input, ['A', 'B']), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(calls.at(-1), { op: 'delete', table: 'polls', filters: [['id', 'p1']] });
});

test('setStatus moves a poll to any state and says why a poll cannot leave draft', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ ...pollRow, status: 'archived' }] }));
  const res = await repo.setStatus('p1', 'archived');
  assert.equal(res.ok && res.value.status, 'archived');
  assert.deepEqual(calls[0].payload, { status: 'archived' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '23514', message: 'raw' } })).repo.setStatus('p1', 'published'), { ok: false, labelKey: 'polls.manage.error.options_min' });
  assert.deepEqual(await fakeClient(() => ({ data: [] })).repo.setStatus('p1', 'ended'), { ok: false, labelKey: 'content.error.not_allowed' }, 'no row changed means the caller may not');
  assert.deepEqual(await repo.setStatus('p1', 'completed' as never), { ok: false, labelKey: 'content.error.empty' });
});

test('update sends only the poll settings, and rejects a closing time before the opening', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [pollRow] }));
  assert.deepEqual(await repo.update('p1', { ...input, startAt: '2027-05-02T09:00:00Z', endAt: '2027-05-01T09:00:00Z' }), { ok: false, labelKey: 'polls.manage.error.end_before_start' });
  assert.equal(calls.length, 0);
  assert.equal((await repo.update('p1', input)).ok, true);
  assert.deepEqual(Object.keys(calls[0].payload as object).sort(), ['allow_vote_change', 'end_at', 'question', 'results_visibility', 'session_id', 'start_at']);
});

test('setOptions on a published poll is refused by the database and reported', async () => {
  const { repo } = fakeClient((c) => (c.op === 'delete' ? { error: { code: '23514', message: 'raw' } } : { data: [] }));
  assert.deepEqual(await repo.setOptions({ id: 'p1', organisationId: 'o1', eventId: 'e1' }, ['A', 'B']), { ok: false, labelKey: 'polls.manage.error.save' });
});

test('renameOption and remove report a denied write', async () => {
  const empty = fakeClient(() => ({ data: [] }));
  assert.deepEqual(await empty.repo.renameOption('a1', 'New'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await empty.repo.remove('p1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await empty.repo.renameOption('a1', ' '), { ok: false, labelKey: 'polls.manage.error.option_required' });
  const fine = fakeClient(() => ({ data: [{ id: 'p1' }] }));
  assert.deepEqual(await fine.repo.remove('p1'), { ok: true, value: { id: 'p1' } });
});
