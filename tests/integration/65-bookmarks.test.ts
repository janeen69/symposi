import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { BookmarksRepository, ScheduleRepository } from '@symposi/data-access';
import { cleanup, clientFor, makeEvent, memberOf, organiserAal2, preflight, sql } from './harness';
import { must } from './content-helpers';

before(preflight);
after(cleanup);

const start = '2027-06-01T08:00:00.000Z';
const end = '2027-06-01T09:00:00.000Z';

async function world() {
  const { orgId, eventId } = await makeEvent();
  const scope = { organisationId: orgId, eventId };
  const editor = await organiserAal2(orgId, eventId, ['organiser_editor']);
  const schedule = new ScheduleRepository(editor.supabase);
  const live = must(await schedule.createSession(scope, { title: 'Keynote', startAt: start, endAt: end }, { isPublished: true }));
  const draft = must(await schedule.createSession(scope, { title: 'Draft', startAt: start, endAt: end }));
  const ann = await memberOf(orgId, eventId, ['attendee']);
  const bob = await memberOf(orgId, eventId, ['attendee']);
  return { orgId, eventId, scope, editor, live, draft, ann, bob, annRepo: new BookmarksRepository(ann.supabase), bobRepo: new BookmarksRepository(bob.supabase) };
}

test('an attendee bookmarks and removes; both are idempotent and only theirs is visible', async () => {
  const w = await world();
  assert.deepEqual(must(await w.annRepo.add(w.scope, w.live.id)), { sessionId: w.live.id });
  must(await w.annRepo.add(w.scope, w.live.id)); // twice is fine
  const list = must(await w.annRepo.list(w.eventId));
  assert.deepEqual(list.map((b) => b.sessionId), [w.live.id]);
  assert.equal(list[0].id, w.live.id);
  assert.deepEqual(must(await w.bobRepo.list(w.eventId)), [], 'another attendee sees none');
  must(await w.annRepo.remove(w.live.id));
  must(await w.annRepo.remove(w.live.id)); // removing again is fine
  assert.deepEqual(must(await w.annRepo.list(w.eventId)), []);
});

test('a draft or unknown session is refused with a label key; organisers and strangers read nothing', async () => {
  const w = await world();
  assert.deepEqual(await w.annRepo.add(w.scope, w.draft.id), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await w.annRepo.add(w.scope, '00000000-0000-0000-0000-000000ffffff'), { ok: false, labelKey: 'content.error.not_allowed' });
  must(await w.annRepo.add(w.scope, w.live.id));
  assert.deepEqual(must(await new BookmarksRepository(w.editor.supabase).list(w.eventId)), [], 'an organiser editor sees no attendee bookmarks');
  const stranger = await makeEvent();
  const outsider = await memberOf(stranger.orgId, stranger.eventId, ['attendee']);
  assert.deepEqual(must(await new BookmarksRepository(outsider.supabase).list(w.eventId)), []);
  assert.deepEqual(await new BookmarksRepository(outsider.supabase).add(w.scope, w.live.id), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(must(await new BookmarksRepository(clientFor()).list(w.eventId)), []);
  assert.equal((await sql`select count(*)::int as n from public.bookmarks where event_id = ${w.eventId}`)[0].n, 1);
});

test('removing someone else’s bookmark changes nothing', async () => {
  const w = await world();
  must(await w.annRepo.add(w.scope, w.live.id));
  must(await w.bobRepo.remove(w.live.id)); // success, but it matched none of his rows
  assert.equal((await sql`select count(*)::int as n from public.bookmarks where event_id = ${w.eventId}`)[0].n, 1);
});
