import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ScheduleRepository } from './schedule-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { op: 'select' | 'insert' | 'update' | 'delete' | 'rpc'; table: string; filters: [string, unknown][]; orders: string[]; columns?: string; payload?: Record<string, unknown> };

/** A chainable stand-in for supabase-js's query builder. `handler` decides each reply and may throw to simulate a network failure. */
function fakeClient(handler: (call: Call, index: number) => Reply) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { op: 'select', table, filters: [], orders: [] };
      const builder: Record<string, unknown> = {
        select(columns?: string) { call.columns = columns; return builder; },
        insert(payload: Record<string, unknown>) { call.op = 'insert'; call.payload = payload; return builder; },
        update(payload: Record<string, unknown>) { call.op = 'update'; call.payload = payload; return builder; },
        delete() { call.op = 'delete'; return builder; },
        eq(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        order(col: string) { call.orders.push(col); return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) {
          const index = calls.push(call) - 1;
          try { resolve(handler(call, index)); } catch (e) { reject(e); }
        },
      };
      return builder;
    },
    rpc(name: string, args: Record<string, unknown>) {
      const call: Call = { op: 'rpc', table: name, filters: [], orders: [], payload: args };
      const index = calls.push(call) - 1;
      try { return Promise.resolve(handler(call, index)); } catch (e) { return Promise.reject(e); }
    },
  };
  return { repo: new ScheduleRepository(client as unknown as SupabaseClient), calls };
}

const stamp = { created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z' };
const listRow = { id: 'r1', organisation_id: 'o1', event_id: 'e1', sort_order: 0, ...stamp };
const pubRow = { ...listRow, is_published: false };
const scope = { organisationId: 'o1', eventId: 'e1' };
const ok = (data: unknown): Reply => ({ data, error: null });
const err = (code: string, message = 'raw database text'): Reply => ({ error: { code, message } });
const startAt = '2027-06-01T08:00:00.000Z';
const endAt = '2027-06-01T09:00:00.000Z';

// =============================================================================== reading

test('listSchedule: six reads of one event, mapped to camelCase, as one set', async () => {
  const rows: Record<string, unknown[]> = {
    tracks: [{ ...listRow, id: 't1', name: 'Engineering' }],
    rooms: [{ ...listRow, id: 'r1', name: 'Hall A', venue_id: 'v1' }],
    session_types: [{ ...listRow, id: 'y1', name: 'Workshop' }],
    speakers: [{ ...pubRow, id: 'sp1', name: 'Ada', job_title: null, company: 'Acme', bio_md: 'Bio' }],
    sessions: [{ ...pubRow, id: 's1', title: 'Keynote', abstract_md: null, start_at: '2027-06-01T08:00:00+00:00', end_at: '2027-06-01T09:00:00+00:00', room_id: 'r1', track_id: 't1', session_type_id: null, feedback_code: 'K7M2P' }],
    session_speakers: [{ event_id: 'e1', session_id: 's1', speaker_id: 'sp1', sort_order: 0 }],
  };
  const { repo, calls } = fakeClient((c) => ok(rows[c.table]));
  const res = await repo.listSchedule('e1');
  assert.ok(res.ok);
  assert.deepEqual(res.value.tracks, [{ id: 't1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, createdAt: stamp.created_at, updatedAt: stamp.updated_at, name: 'Engineering' }]);
  assert.deepEqual(res.value.rooms[0], { id: 'r1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, createdAt: stamp.created_at, updatedAt: stamp.updated_at, name: 'Hall A', venueId: 'v1' });
  assert.deepEqual(res.value.speakers[0], { id: 'sp1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: stamp.created_at, updatedAt: stamp.updated_at, name: 'Ada', jobTitle: null, company: 'Acme', bioMd: 'Bio' });
  assert.deepEqual(res.value.sessions[0], {
    id: 's1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: stamp.created_at, updatedAt: stamp.updated_at,
    title: 'Keynote', abstractMd: null, startAt, endAt, roomId: 'r1', trackId: 't1', sessionTypeId: null, feedbackCode: 'K7M2P',
  });
  assert.deepEqual(res.value.sessionSpeakers, [{ eventId: 'e1', sessionId: 's1', speakerId: 'sp1', sortOrder: 0 }]);
  assert.deepEqual(calls.map((c) => c.table).sort(), ['rooms', 'session_speakers', 'session_types', 'sessions', 'speakers', 'tracks']);
  for (const c of calls) assert.deepEqual(c.filters, [['event_id', 'e1']]);
});

test('reading order: lists and speakers by their order; sessions by time; links by session then position', async () => {
  const { repo, calls } = fakeClient(() => ok([]));
  await repo.listSchedule('e1');
  const orders = Object.fromEntries(calls.map((c) => [c.table, c.orders]));
  assert.deepEqual(orders['tracks'], ['sort_order', 'created_at', 'id']);
  assert.deepEqual(orders['rooms'], ['sort_order', 'created_at', 'id']);
  assert.deepEqual(orders['session_types'], ['sort_order', 'created_at', 'id']);
  assert.deepEqual(orders['speakers'], ['sort_order', 'created_at', 'id']);
  assert.deepEqual(orders['sessions'], ['start_at', 'end_at', 'title', 'id']);
  assert.deepEqual(orders['session_speakers'], ['session_id', 'sort_order', 'speaker_id']);
});

test('listSchedule: one failed read fails the whole set, with a label key and no raw text', async () => {
  const { repo } = fakeClient((c) => (c.table === 'sessions' ? err('XX000', 'secret table detail') : ok([])));
  const res = await repo.listSchedule('e1');
  assert.deepEqual(res, { ok: false, labelKey: 'content.error.generic' });
  assert.ok(!JSON.stringify(res).includes('secret'));
});

test('a network failure while reading is a generic label key, not an exception', async () => {
  const { repo } = fakeClient(() => { throw new Error('offline'); });
  assert.deepEqual(await repo.listSchedule('e1'), { ok: false, labelKey: 'content.error.generic' });
});

// =============================================================================== writing

test('createSession: validates before any request, then sends snake_case with the event and organisation', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...pubRow, title: 'Keynote', abstract_md: null, start_at: startAt, end_at: endAt, room_id: null, track_id: null, session_type_id: null }]));
  const res = await repo.createSession(scope, { title: 'Keynote', startAt, endAt, roomId: 'r9', extra: 'ignored' } as never);
  assert.ok(res.ok);
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', title: 'Keynote', start_at: startAt, end_at: endAt, room_id: 'r9' });
  assert.equal(calls.length, 1);
});

test('createSession: an end that is not after the start is refused with bad_time and sends nothing', async () => {
  const { repo, calls } = fakeClient(() => ok([]));
  assert.deepEqual(await repo.createSession(scope, { title: 'T', startAt: endAt, endAt: startAt }), { ok: false, labelKey: 'content.error.bad_time' });
  assert.deepEqual(await repo.createSession(scope, { title: 'T', startAt, endAt: startAt }), { ok: false, labelKey: 'content.error.bad_time' });
  assert.equal(calls.length, 0);
});

test('create: a blank or too long text is refused by label key before any request', async () => {
  const { repo, calls } = fakeClient(() => ok([]));
  assert.deepEqual(await repo.createTrack(scope, { name: '  ' }), { ok: false, labelKey: 'content.error.empty' });
  assert.deepEqual(await repo.createSpeaker(scope, { name: 'x'.repeat(121) }), { ok: false, labelKey: 'content.error.too_long' });
  assert.deepEqual(await repo.createSession(scope, { title: 'a\nb', startAt, endAt }), { ok: false, labelKey: 'content.error.line_breaks' });
  assert.equal(calls.length, 0);
});

test('create: lists never send a publish state; speakers and sessions may', async () => {
  const { repo, calls } = fakeClient((c) => ok([c.table === 'tracks' ? { ...listRow, name: 'A' } : { ...pubRow, name: 'A', title: 'A', start_at: startAt, end_at: endAt }]));
  await repo.createTrack(scope, { name: 'A' }, { isPublished: true, sortOrder: 4 });
  await repo.createSpeaker(scope, { name: 'A' }, { isPublished: true });
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', name: 'A', sort_order: 4 });
  assert.deepEqual(calls[1].payload, { organisation_id: 'o1', event_id: 'e1', name: 'A', is_published: true });
});

test('createRoom: the venue is optional and markup in names is sent as typed', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...listRow, name: '<b>Hall</b>', venue_id: null }]));
  const res = await repo.createRoom(scope, { name: '<b>Hall</b>', venueId: null });
  assert.ok(res.ok);
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', name: '<b>Hall</b>', venue_id: null });
});

test('update: sends only the fields given, never updated_by or another event', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...pubRow, title: 'New', abstract_md: null, start_at: startAt, end_at: endAt }]));
  await repo.updateSession('s1', { title: 'New', updated_by: 'someone', event_id: 'other' } as never);
  assert.deepEqual(calls[0].payload, { title: 'New' });
  assert.deepEqual(calls[0].filters, [['id', 's1']]);
});

test('update: an empty patch, or a time range that is wrong, sends nothing', async () => {
  const { repo, calls } = fakeClient(() => ok([]));
  assert.deepEqual(await repo.updateSession('s1', {}), { ok: false, labelKey: 'content.error.empty' });
  assert.deepEqual(await repo.updateSession('s1', { startAt: endAt, endAt: startAt }), { ok: false, labelKey: 'content.error.bad_time' });
  assert.equal(calls.length, 0);
});

test('update: a row that matches nothing is reported as not allowed (missing or hidden by RLS)', async () => {
  const { repo } = fakeClient(() => ok([]));
  assert.deepEqual(await repo.updateSpeaker('sp1', { name: 'X' }), { ok: false, labelKey: 'content.error.not_allowed' });
});

test('database errors become label keys: not allowed, duplicate, bad time; anything else is generic with no raw text', async () => {
  const cases: [Reply, string][] = [
    [err('42501'), 'content.error.not_allowed'],
    [err('23505'), 'content.error.duplicate'],
    [err('23514', 'new row for relation "sessions" violates check constraint "sessions_time_check"'), 'content.error.bad_time'],
    [err('23514', 'violates check constraint "tracks_name_check"'), 'content.error.generic'],
    [err('23503', 'insert or update on table "sessions" violates foreign key constraint'), 'content.error.generic'],
  ];
  for (const [reply, key] of cases) {
    const { repo } = fakeClient(() => reply);
    const res = await repo.createTrack(scope, { name: 'A' });
    assert.deepEqual(res, { ok: false, labelKey: key }, JSON.stringify(reply));
  }
});

// =============================================================================== publish, order, delete

test('setPublished: updates one speaker or session and returns the new state', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...pubRow, is_published: true, name: 'A' }]));
  assert.deepEqual(await repo.setPublished('speaker', 'sp1', true), { ok: true, value: { id: 'sp1', isPublished: true } });
  assert.deepEqual(calls[0].payload, { is_published: true });
  assert.equal(calls[0].table, 'speakers');
  await repo.setPublished('session', 's1', false);
  assert.equal(calls[1].table, 'sessions');
});

test('reorder: one update per row in order, inside the event; refuses repeats; stops at the first failure', async () => {
  const { repo, calls } = fakeClient(() => ok([{ id: 'x' }]));
  assert.deepEqual(await repo.reorder('track', 'e1', ['b', 'a', 'c']), { ok: true, value: { updated: 3 } });
  assert.deepEqual(calls.map((c) => c.payload), [{ sort_order: 0 }, { sort_order: 1 }, { sort_order: 2 }]);
  assert.deepEqual(calls.map((c) => c.filters[0][1]), ['b', 'a', 'c']);
  for (const c of calls) assert.deepEqual(c.filters[1], ['event_id', 'e1']);
  assert.deepEqual(await repo.reorder('track', 'e1', ['a', 'a']), { ok: false, labelKey: 'content.error.empty' });
  assert.deepEqual(await repo.reorder('track', 'e1', []), { ok: false, labelKey: 'content.error.empty' });
  const failing = fakeClient((_c, i) => (i === 1 ? ok([]) : ok([{ id: 'x' }])));
  assert.deepEqual(await failing.repo.reorder('room', 'e1', ['a', 'b', 'c']), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.equal(failing.calls.length, 2, 'it stopped');
});

test('delete: removed when a row went; denied when it is still there; nothing to delete when it is gone', async () => {
  const removed = fakeClient(() => ok([{ id: 't1' }]));
  assert.deepEqual(await removed.repo.deleteTrack('t1'), { ok: true, value: { removed: true } });
  const denied = fakeClient((c) => ok(c.op === 'delete' ? [] : [{ id: 't1' }]));
  assert.deepEqual(await denied.repo.deleteRoom('r1'), { ok: false, labelKey: 'content.error.not_allowed' });
  const gone = fakeClient(() => ok([]));
  assert.deepEqual(await gone.repo.deleteSpeaker('sp1'), { ok: true, value: { removed: false } });
});

// =============================================================================== session speakers

test('setSessionSpeakers: one atomic call with the speakers in order', async () => {
  const { repo, calls } = fakeClient(() => ok(2));
  assert.deepEqual(await repo.setSessionSpeakers('s1', ['b', 'a']), { ok: true, value: { count: 2 } });
  assert.deepEqual(calls, [{ op: 'rpc', table: 'set_session_speakers', filters: [], orders: [], payload: { p_session_id: 's1', p_speaker_ids: ['b', 'a'] } }]);
});

test('setSessionSpeakers: the same speaker twice is refused without a request; an empty list clears', async () => {
  const { repo, calls } = fakeClient(() => ok(0));
  assert.deepEqual(await repo.setSessionSpeakers('s1', ['a', 'a']), { ok: false, labelKey: 'content.error.duplicate' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await repo.setSessionSpeakers('s1', []), { ok: true, value: { count: 0 } });
});

test('setSessionSpeakers: a refusal or failure is a label key and never raw text', async () => {
  assert.deepEqual(await fakeClient(() => err('42501')).repo.setSessionSpeakers('s1', ['a']), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => err('23503', 'secret')).repo.setSessionSpeakers('s1', ['a']), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await fakeClient(() => { throw new Error('offline'); }).repo.setSessionSpeakers('s1', ['a']), { ok: false, labelKey: 'content.error.generic' });
});
