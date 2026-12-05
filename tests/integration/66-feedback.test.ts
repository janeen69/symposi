import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { FeedbackRepository, ScheduleRepository } from '@symposi/data-access';
import { cleanup, clientFor, makeEvent, memberOf, organiserAal2, preflight, sql } from './harness';
import { must } from './content-helpers';

before(preflight);
after(cleanup);

const past = { startAt: '2020-06-01T08:00:00.000Z', endAt: '2020-06-01T09:00:00.000Z' };
const future = { startAt: '2999-06-01T08:00:00.000Z', endAt: '2999-06-01T09:00:00.000Z' };

async function world() {
  const { orgId, eventId } = await makeEvent();
  const scope = { organisationId: orgId, eventId };
  const editor = await organiserAal2(orgId, eventId, ['organiser_editor']);
  const schedule = new ScheduleRepository(editor.supabase);
  const live = must(await schedule.createSession(scope, { title: 'Keynote', ...past }, { isPublished: true }));
  const draft = must(await schedule.createSession(scope, { title: 'Draft', ...past }));
  const later = must(await schedule.createSession(scope, { title: 'Tomorrow', ...future }, { isPublished: true }));
  const ann = await memberOf(orgId, eventId, ['attendee']);
  const bob = await memberOf(orgId, eventId, ['attendee']);
  const input = (sessionId: string, rating = 4, comment: string | null = 'Good') => ({ ...scope, sessionId, rating, comment });
  return { orgId, eventId, scope, editor, schedule, live, draft, later, ann, bob, input, annRepo: new FeedbackRepository(ann.supabase), bobRepo: new FeedbackRepository(bob.supabase) };
}

test('the repository reads each session’s generated code and an editor can renew it', async () => {
  const w = await world();
  const sessions = must(await w.schedule.listSessions(w.eventId));
  for (const s of sessions) assert.match(s.feedbackCode, /^[A-HJKMNP-Z2-9]{5}$/);
  const renewed = must(await new FeedbackRepository(w.editor.supabase).regenerateCode(w.live.id));
  assert.match(renewed.feedbackCode, /^[A-HJKMNP-Z2-9]{5}$/);
  const again = must(await w.schedule.listSessions(w.eventId)).find((s) => s.id === w.live.id);
  assert.equal(again?.feedbackCode, renewed.feedbackCode);
  assert.deepEqual(await new FeedbackRepository(w.ann.supabase).regenerateCode(w.live.id), { ok: false, labelKey: 'content.error.not_allowed' }, 'an attendee cannot renew a code');
});

test('an attendee submits, edits and reads only their own feedback; sending it twice is harmless', async () => {
  const w = await world();
  const first = must(await w.annRepo.submit({ ...w.input(w.live.id), submittedAt: '2020-06-01T08:30:00.000Z' }));
  assert.equal(first.id, w.live.id);
  assert.equal(first.submittedAt, '2020-06-01T08:30:00.000Z');
  assert.ok(new Date(first.createdAt).getTime() > new Date('2024-01-01').getTime(), 'created_at is the server time');
  must(await w.annRepo.submit({ ...w.input(w.live.id), submittedAt: '2020-06-01T08:30:00.000Z' })); // the same write twice
  const edited = must(await w.annRepo.submit(w.input(w.live.id, 5, null)));
  assert.equal(edited.rating, 5);
  assert.equal(edited.comment, null);
  assert.equal(edited.createdAt, first.createdAt, 'an edit keeps created_at');
  assert.ok(new Date(edited.updatedAt) >= new Date(first.updatedAt));
  assert.deepEqual(must(await w.annRepo.listOwn(w.eventId)).map((f) => [f.sessionId, f.rating]), [[w.live.id, 5]]);
  assert.deepEqual(must(await w.bobRepo.listOwn(w.eventId)), [], 'another attendee sees none of it');
  assert.equal((await sql`select count(*)::int as n from public.session_feedback where event_id = ${w.eventId}`)[0].n, 1);
});

test('a draft session, a session that has not started and an unknown session are refused with a label key', async () => {
  const w = await world();
  assert.deepEqual(await w.annRepo.submit(w.input(w.draft.id)), { ok: false, labelKey: 'feedback.error.not_sent' });
  assert.deepEqual(await w.annRepo.submit(w.input(w.later.id)), { ok: false, labelKey: 'feedback.error.not_sent' });
  assert.deepEqual(await w.annRepo.submit(w.input('00000000-0000-0000-0000-000000ffffff')), { ok: false, labelKey: 'feedback.error.not_sent' });
  assert.equal((await sql`select count(*)::int as n from public.session_feedback where event_id = ${w.eventId}`)[0].n, 0);
});

test('strangers, anonymous callers and non-members are refused and read nothing', async () => {
  const w = await world();
  must(await w.annRepo.submit(w.input(w.live.id)));
  const other = await makeEvent();
  const outsider = await memberOf(other.orgId, other.eventId, ['attendee']);
  const outsiderRepo = new FeedbackRepository(outsider.supabase);
  assert.deepEqual(must(await outsiderRepo.listOwn(w.eventId)), []);
  assert.deepEqual(await outsiderRepo.submit(w.input(w.live.id)), { ok: false, labelKey: 'feedback.error.not_sent' });
  assert.deepEqual(must(await outsiderRepo.listForSession(w.eventId, w.live.id)), [], 'an outsider reads no entries');
  assert.deepEqual(await new FeedbackRepository(clientFor()).listOwn(w.eventId), { ok: false, labelKey: 'content.error.not_allowed' });
  const org = await organiserAal2(other.orgId, other.eventId, ['organiser_owner']);
  assert.deepEqual(must(await new FeedbackRepository(org.supabase).listForSession(w.eventId, w.live.id)), [], 'an organiser of another organisation reads none');
  assert.deepEqual(must(await new FeedbackRepository(org.supabase).summary(w.eventId)), []);
});

test('an organiser reads every entry with its author and the summary; an organiser who is also an attendee holds only their own rows in the attendee list', async () => {
  const w = await world();
  must(await w.annRepo.submit(w.input(w.live.id, 4, 'Annie’s view')));
  must(await w.bobRepo.submit(w.input(w.live.id, 2, '<b>markup</b>')));
  const both = await organiserAal2(w.orgId, w.eventId, ['organiser_viewer', 'attendee']);
  const bothRepo = new FeedbackRepository(both.supabase);
  must(await bothRepo.submit(w.input(w.live.id, 3, null)));

  const entries = must(await new FeedbackRepository(w.editor.supabase).listForSession(w.eventId, w.live.id));
  assert.equal(entries.length, 3);
  assert.deepEqual(entries.map((e) => e.userId).sort(), [w.ann.userId, w.bob.userId, both.userId].sort());
  const annEntry = entries.find((e) => e.userId === w.ann.userId);
  assert.equal(annEntry?.comment, 'Annie’s view');
  assert.ok(annEntry && annEntry.authorName !== undefined, 'the author name is looked up (null when the person has none)');
  assert.equal(entries.find((e) => e.userId === w.bob.userId)?.comment, '<b>markup</b>', 'comments come back as plain text, unchanged');

  assert.deepEqual(must(await new FeedbackRepository(w.editor.supabase).summary(w.eventId)), [{ sessionId: w.live.id, count: 3, average: 3 }]);
  assert.deepEqual(must(await bothRepo.listOwn(w.eventId)).map((f) => f.rating), [3], 'the attendee list holds only the caller’s own row');
  assert.deepEqual(must(await w.annRepo.summary(w.eventId)), [{ sessionId: w.live.id, count: 1, average: 4 }], 'an attendee’s summary counts only their own row');
});

test('an author name is read for organisers when the profile has one', async () => {
  const w = await world();
  await sql`update public.profiles set display_name = 'Annie Attendee' where user_id = ${w.ann.userId}`;
  must(await w.annRepo.submit(w.input(w.live.id)));
  const entries = must(await new FeedbackRepository(w.editor.supabase).listForSession(w.eventId, w.live.id));
  assert.equal(entries[0].authorName, 'Annie Attendee');
});
