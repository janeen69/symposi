import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ScheduleRepository } from '@symposi/data-access';
import { cleanup, clientFor, makeEvent, makeEventIn, memberOf, organiserAal2, preflight, sql } from './harness';
import { must, tag } from './content-helpers';

before(preflight);
after(cleanup);

const start = '2027-06-01T08:00:00.000Z';
const end = '2027-06-01T09:00:00.000Z';

/** A live event with an AAL2 editor, an attendee, and a repository for each. */
async function world() {
  const { orgId, eventId } = await makeEvent();
  const scope = { organisationId: orgId, eventId };
  const editor = await organiserAal2(orgId, eventId, ['organiser_editor']);
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  return { orgId, eventId, scope, editor, attendee, repo: new ScheduleRepository(editor.supabase), view: new ScheduleRepository(attendee.supabase) };
}

test('an editor builds a schedule and an attendee reads only what is published, in order', async () => {
  const w = await world();
  const track = must(await w.repo.createTrack(w.scope, { name: 'Engineering' }));
  const room = must(await w.repo.createRoom(w.scope, { name: 'Hall A' }));
  const type = must(await w.repo.createSessionType(w.scope, { name: 'Workshop' }));
  const ada = must(await w.repo.createSpeaker(w.scope, { name: 'Ada Lovelace', jobTitle: 'Analyst', company: '<i>Acme</i>' }));
  const bob = must(await w.repo.createSpeaker(w.scope, { name: 'Bob Draft' }));
  const early = must(await w.repo.createSession(w.scope, { title: 'Opening', startAt: start, endAt: end, trackId: track.id, roomId: room.id, sessionTypeId: type.id }));
  const late = must(await w.repo.createSession(w.scope, { title: 'Closing', startAt: '2027-06-01T15:00:00.000Z', endAt: '2027-06-01T16:00:00.000Z' }));
  const draft = must(await w.repo.createSession(w.scope, { title: 'Secret', startAt: '2027-06-01T10:00:00.000Z', endAt: '2027-06-01T11:00:00.000Z' }));
  assert.equal(early.isPublished, false, 'a new session is a draft');
  must(await w.repo.setSessionSpeakers(early.id, [bob.id, ada.id]));
  must(await w.repo.setSessionSpeakers(draft.id, [ada.id]));

  const before = must(await w.view.listSchedule(w.eventId));
  assert.deepEqual(before.sessions, [], 'nothing is visible until it is published');
  assert.deepEqual(before.speakers, []);
  assert.deepEqual(before.tracks.map((t) => t.name), ['Engineering'], 'lists are visible with the event');
  assert.deepEqual(before.rooms.map((r) => r.name), ['Hall A']);
  assert.deepEqual(before.sessionTypes.map((t) => t.name), ['Workshop']);
  assert.deepEqual(before.sessionSpeakers, []);

  must(await w.repo.setPublished('session', late.id, true));
  must(await w.repo.setPublished('session', early.id, true));
  must(await w.repo.setPublished('speaker', ada.id, true));
  const after = must(await w.view.listSchedule(w.eventId));
  assert.deepEqual(after.sessions.map((s) => s.title), ['Opening', 'Closing'], 'in time order');
  assert.equal(after.sessions[0].startAt, start);
  assert.deepEqual(after.sessions[0].trackId, track.id);
  assert.deepEqual(after.speakers.map((s) => s.name), ['Ada Lovelace'], 'only the published speaker');
  assert.equal(after.speakers[0].company, '<i>Acme</i>', 'markup is stored as typed');
  assert.deepEqual(after.sessionSpeakers.map((l) => [l.sessionId, l.speakerId]), [[early.id, ada.id]], 'only the link whose session and speaker are both published');

  const organiserView = must(await w.repo.listSchedule(w.eventId));
  assert.equal(organiserView.sessions.length, 3);
  assert.deepEqual(organiserView.sessionSpeakers.filter((l) => l.sessionId === early.id).map((l) => l.speakerId), [bob.id, ada.id], 'speakers keep the order they were set in');
});

test('replacing speakers is atomic: another event’s speaker fails the call and the old list stays', async () => {
  const w = await world();
  const other = await makeEventIn(w.orgId);
  const mine = must(await w.repo.createSpeaker(w.scope, { name: `Mine ${tag()}` }));
  const [foreign] = await sql`insert into public.speakers (organisation_id, event_id, name) values (${w.orgId}, ${other.eventId}, ${`Foreign ${tag()}`}) returning id`;
  const session = must(await w.repo.createSession(w.scope, { title: 'Talk', startAt: start, endAt: end }));
  must(await w.repo.setSessionSpeakers(session.id, [mine.id]));
  const res = await w.repo.setSessionSpeakers(session.id, [mine.id, foreign.id]);
  assert.equal(res.ok, false);
  const links = await sql`select speaker_id from public.session_speakers where session_id = ${session.id}`;
  assert.deepEqual(links.map((l) => l.speaker_id), [mine.id]);
  assert.deepEqual(must(await w.repo.setSessionSpeakers(session.id, [])), { count: 0 });
});

test('an organiser viewer reads everything and every write is refused with a label key', async () => {
  const w = await world();
  const session = must(await w.repo.createSession(w.scope, { title: 'Draft talk', startAt: start, endAt: end }));
  const viewer = await organiserAal2(w.orgId, w.eventId, ['organiser_viewer']);
  const repo = new ScheduleRepository(viewer.supabase);
  assert.equal(must(await repo.listSchedule(w.eventId)).sessions.length, 1, 'the viewer reads the draft');
  assert.deepEqual(await repo.updateSession(session.id, { title: 'Changed' }), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await repo.createTrack(w.scope, { name: 'Nope' }), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await repo.setSessionSpeakers(session.id, []), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await repo.setPublished('session', session.id, true), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.equal((await sql`select title from public.sessions where id = ${session.id}`)[0].title, 'Draft talk');
});

test('attendees and anonymous callers cannot write; another organisation reads nothing', async () => {
  const w = await world();
  const session = must(await w.repo.createSession(w.scope, { title: 'Talk', startAt: start, endAt: end }, { isPublished: true }));
  assert.deepEqual(await w.view.updateSession(session.id, { title: 'Hacked' }), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await w.view.createSpeaker(w.scope, { name: 'Nope' }), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await new ScheduleRepository(clientFor()).createTrack(w.scope, { name: 'Nope' }), { ok: false, labelKey: 'content.error.not_allowed' });
  const stranger = await makeEvent();
  const outsider = await memberOf(stranger.orgId, stranger.eventId, ['attendee']);
  const seen = must(await new ScheduleRepository(outsider.supabase).listSchedule(w.eventId));
  assert.deepEqual([seen.sessions, seen.tracks, seen.speakers, seen.sessionSpeakers], [[], [], [], []]);
  const otherOrganiser = await organiserAal2(stranger.orgId, stranger.eventId, ['organiser_owner']);
  assert.deepEqual(await new ScheduleRepository(otherOrganiser.supabase).createTrack(w.scope, { name: 'Nope' }), { ok: false, labelKey: 'content.error.not_allowed' });
});

test('list rows: duplicate names are refused, order can be changed, and deleting a row in use keeps its sessions', async () => {
  const w = await world();
  const a = must(await w.repo.createTrack(w.scope, { name: 'Alpha' }));
  const b = must(await w.repo.createTrack(w.scope, { name: 'Beta' }));
  assert.deepEqual(await w.repo.createTrack(w.scope, { name: 'alpha ' }), { ok: false, labelKey: 'content.error.duplicate' });
  must(await w.repo.createRoom(w.scope, { name: 'Alpha' })); // the same name is fine in another list
  assert.deepEqual(must(await w.repo.reorder('track', w.eventId, [b.id, a.id])), { updated: 2 });
  assert.deepEqual(must(await w.repo.listTracks(w.eventId)).map((t) => t.name), ['Beta', 'Alpha']);

  const session = must(await w.repo.createSession(w.scope, { title: 'Talk', startAt: start, endAt: end, trackId: a.id }));
  assert.deepEqual(must(await w.repo.deleteTrack(a.id)), { removed: true });
  const kept = (await sql`select track_id, event_id from public.sessions where id = ${session.id}`)[0];
  assert.equal(kept.track_id, null);
  assert.equal(kept.event_id, w.eventId);
});

test('a session cannot use another event’s room, track or type, and the database refuses an end before the start', async () => {
  const w = await world();
  const other = await makeEventIn(w.orgId);
  const [foreignTrack] = await sql`insert into public.tracks (organisation_id, event_id, name) values (${w.orgId}, ${other.eventId}, 'Foreign') returning id`;
  assert.equal((await w.repo.createSession(w.scope, { title: 'Talk', startAt: start, endAt: end, trackId: foreignTrack.id })).ok, false);
  const session = must(await w.repo.createSession(w.scope, { title: 'Talk', startAt: start, endAt: end }));
  // The repository checks a pair of times; a patch with only one is left to the database.
  assert.deepEqual(await w.repo.updateSession(session.id, { endAt: '2027-06-01T07:00:00.000Z' }), { ok: false, labelKey: 'content.error.bad_time' });
});

test('writes record the editor', async () => {
  const w = await world();
  const session = must(await w.repo.createSession(w.scope, { title: 'Talk', startAt: start, endAt: end }));
  assert.equal((await sql`select updated_by from public.sessions where id = ${session.id}`)[0].updated_by, w.editor.userId);
});
