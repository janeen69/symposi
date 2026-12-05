import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { EventsRepository } from './events-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { table: string; filters: [string, string, unknown][]; orders: string[]; columns?: string; update?: unknown };

function fakeClient(handler: (call: Call) => Reply, userId: string | null = 'u1') {
  const calls: Call[] = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }) },
    from(table: string) {
      const call: Call = { table, filters: [], orders: [] };
      const builder: Record<string, unknown> = {
        select(columns?: string) { call.columns = columns; return builder; },
        update(payload: unknown) { call.update = payload; return builder; },
        eq(col: string, val: unknown) { call.filters.push(['eq', col, val]); return builder; },
        in(col: string, val: unknown) { call.filters.push(['in', col, val]); return builder; },
        order(col: string) { call.orders.push(col); return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) {
          calls.push(call);
          try { resolve(handler(call)); } catch (e) { reject(e); }
        },
      };
      return builder;
    },
  };
  return { repo: new EventsRepository(client as unknown as SupabaseClient), calls };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: 'e1', organisation_id: 'o1', slug: 'spring-summit', name: 'Spring Summit', status: 'live',
  start_date: '2027-05-01', end_date: '2027-05-02', timezone: 'Europe/London', primary_colour: '#112233', accent_colour: null, feedback_window_hours: 24, ...over,
});

test('listMine maps rows to camelCase, without image paths, soonest first', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [row()], error: null }));
  const res = await repo.listMine();
  assert.deepEqual(res, {
    ok: true,
    value: [{ id: 'e1', organisationId: 'o1', slug: 'spring-summit', name: 'Spring Summit', status: 'live', startDate: '2027-05-01', endDate: '2027-05-02', timezone: 'Europe/London', primaryColour: '#112233', accentColour: null, feedbackWindowHours: 24 }],
  });
  assert.equal(calls[0].table, 'events');
  assert.ok(!calls[0].columns?.includes('logo_path') && !calls[0].columns?.includes('banner_path'));
  assert.deepEqual(calls[0].orders, ['start_date', 'name']);
  assert.deepEqual(calls[0].filters, []);
});

test('listMine returns an empty list when the caller can read nothing', async () => {
  const { repo } = fakeClient(() => ({ data: [], error: null }));
  assert.deepEqual(await repo.listMine(), { ok: true, value: [] });
});

test('listMine sends the status filter when asked, and drops unknown statuses', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [], error: null }));
  await repo.listMine({ statuses: ['published', 'live', 'bogus' as never] });
  assert.deepEqual(calls[0].filters, [['in', 'status', ['published', 'live']]]);
});

test('a denied read maps to the not-allowed label and a raw error never leaks', async () => {
  const { repo } = fakeClient(() => ({ error: { code: '42501', message: 'raw database text' } }));
  assert.deepEqual(await repo.listMine(), { ok: false, labelKey: 'shell.error.not_allowed' });
  const other = fakeClient(() => ({ error: { code: 'XX000', message: 'raw database text' } }));
  assert.deepEqual(await other.repo.listMine(), { ok: false, labelKey: 'shell.error.generic' });
});

test('a thrown failure (network) maps to the generic label', async () => {
  const { repo } = fakeClient(() => { throw new Error('offline'); });
  assert.deepEqual(await repo.listMine(), { ok: false, labelKey: 'shell.error.generic' });
  assert.deepEqual(await repo.findBySlug('x'), { ok: false, labelKey: 'shell.error.generic' });
});

test('findBySlug: zero, one and two matches', async () => {
  const none = fakeClient(() => ({ data: [], error: null }));
  assert.deepEqual(await none.repo.findBySlug('nope'), { ok: true, value: [] });
  assert.deepEqual(none.calls[0].filters, [['eq', 'slug', 'nope']]);

  const one = fakeClient(() => ({ data: [row()], error: null }));
  const r1 = await one.repo.findBySlug('spring-summit');
  assert.ok(r1.ok && r1.value.length === 1);

  const two = fakeClient(() => ({ data: [row(), row({ id: 'e2', organisation_id: 'o2', name: 'Spring Summit (other)' })], error: null }));
  const r2 = await two.repo.findBySlug('spring-summit');
  assert.ok(r2.ok && r2.value.length === 2 && r2.value[0].organisationId !== r2.value[1].organisationId);
});

test('findBySlug sends the status filter too', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [], error: null }));
  await repo.findBySlug('a', { statuses: ['live'] });
  assert.deepEqual(calls[0].filters, [['eq', 'slug', 'a'], ['in', 'status', ['live']]]);
});

test('listMyMemberships asks for the signed-in user’s rows only, maps them, and maps failures to labels', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ event_id: 'e1', roles: ['attendee'] }], error: null }));
  assert.deepEqual(await repo.listMyMemberships(), { ok: true, value: [{ eventId: 'e1', roles: ['attendee'] }] });
  assert.equal(calls[0].table, 'event_memberships');
  assert.deepEqual(calls[0].filters, [['eq', 'user_id', 'u1']], 'organisers can read every membership of their events, so the user filter matters');
  const denied = fakeClient(() => ({ error: { code: '42501' } }));
  assert.deepEqual(await denied.repo.listMyMemberships(), { ok: false, labelKey: 'shell.error.not_allowed' });
  const thrown = fakeClient(() => { throw new Error('x'); });
  assert.deepEqual(await thrown.repo.listMyMemberships(), { ok: false, labelKey: 'shell.error.generic' });
});

test('listMyMemberships with no stored session is empty and asks nothing', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [], error: null }), null);
  assert.deepEqual(await repo.listMyMemberships(), { ok: true, value: [] });
  assert.equal(calls.length, 0);
});

test('setFeedbackWindow updates one event and returns the stored hours', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ feedback_window_hours: 48 }] }));
  assert.deepEqual(await repo.setFeedbackWindow('e1', 48), { ok: true, value: { feedbackWindowHours: 48 } });
  assert.deepEqual(calls[0].update, { feedback_window_hours: 48 });
  assert.deepEqual(calls[0].filters, [['eq', 'id', 'e1']]);
});

test('setFeedbackWindow accepts the limits and makes no request for anything else', async () => {
  const { repo, calls } = fakeClient(() => ({ data: [{ feedback_window_hours: 0 }] }));
  assert.equal((await repo.setFeedbackWindow('e1', 0)).ok, true);
  assert.equal((await repo.setFeedbackWindow('e1', 720)).ok, true);
  const before = calls.length;
  for (const bad of [-1, 721, 1.5, Number.NaN]) assert.deepEqual(await repo.setFeedbackWindow('e1', bad), { ok: false, labelKey: 'feedback.manage.window_invalid' });
  assert.deepEqual(await repo.setFeedbackWindow('', 5), { ok: false, labelKey: 'content.error.empty' });
  assert.equal(calls.length, before);
});

test('setFeedbackWindow: an update that matches no row is not allowed, and database text never reaches the caller', async () => {
  assert.deepEqual(await fakeClient(() => ({ data: [] })).repo.setFeedbackWindow('e1', 5), { ok: false, labelKey: 'shell.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '42501', message: 'raw' } })).repo.setFeedbackWindow('e1', 5), { ok: false, labelKey: 'shell.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => ({ error: { code: '500', message: 'raw' } })).repo.setFeedbackWindow('e1', 5), { ok: false, labelKey: 'shell.error.generic' });
  assert.deepEqual(await fakeClient(() => { throw new Error('offline'); }).repo.setFeedbackWindow('e1', 5), { ok: false, labelKey: 'shell.error.generic' });
});
