// The events repository against the real stack: what each kind of person can list or open by slug.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { EventsRepository, LabelsRepository } from '@symposi/data-access';
import { addMembership, cleanup, clientFor, makeEvent, makeEventIn, memberOf, organiserAal2, preflight, signInWithCode, sql } from './harness';

before(preflight);
after(cleanup);

const slugOf = async (eventId: string) => (await sql`select slug from public.events where id = ${eventId}`)[0].slug as string;
const CURRENT = ['published', 'live'] as const;

function must<T>(r: { ok: true; value: T } | { ok: false; labelKey: string }): T {
  assert.ok(r.ok, JSON.stringify(r));
  return r.value;
}

test('an attendee lists only the current events of their memberships', async () => {
  const live = await makeEvent('live');
  const published = await makeEventIn(live.orgId, 'published');
  const draft = await makeEventIn(live.orgId, 'draft');
  const archived = await makeEventIn(live.orgId, 'archived');
  const notMine = await makeEventIn(live.orgId, 'live');
  const foreign = await makeEvent('live');
  const person = await signInWithCode();
  for (const e of [live, published, draft, archived]) await addMembership(e.orgId, e.eventId, { userId: person.userId }, ['attendee']);

  const repo = new EventsRepository(person.supabase);
  const listed = must(await repo.listMine({ statuses: CURRENT })).map((e) => e.id).sort();
  assert.deepEqual(listed, [live.eventId, published.eventId].sort());
  for (const hidden of [draft.eventId, archived.eventId, notMine.eventId, foreign.eventId]) assert.ok(!listed.includes(hidden));
  // Even without the display filter, RLS keeps drafts and archived events from a participant.
  const unfiltered = must(await repo.listMine()).map((e) => e.id).sort();
  assert.deepEqual(unfiltered, [live.eventId, published.eventId].sort());
});

test('an AAL2 organiser lists their draft event; an AAL1 organiser gets nothing organiser-only', async () => {
  const draft = await makeEvent('draft');
  const organiser = await organiserAal2(draft.orgId, draft.eventId, ['organiser_editor']);
  const listed = must(await new EventsRepository(organiser.supabase).listMine()).map((e) => e.id);
  assert.deepEqual(listed, [draft.eventId]);

  const aal1 = await memberOf(draft.orgId, draft.eventId, ['organiser_editor']);
  assert.deepEqual(must(await new EventsRepository(aal1.supabase).listMine()), [], 'no AAL2, no organiser rows');
  assert.deepEqual(must(await new EventsRepository(aal1.supabase).findBySlug(await slugOf(draft.eventId))), []);
});

test('an unknown slug and a sibling organisation’s slug return the same empty result', async () => {
  const mine = await makeEvent('live');
  const other = await makeEvent('live');
  const person = await memberOf(mine.orgId, mine.eventId, ['attendee']);
  const repo = new EventsRepository(person.supabase);
  assert.deepEqual(must(await repo.findBySlug(await slugOf(other.eventId))), []);
  assert.deepEqual(must(await repo.findBySlug('no-such-event-' + randomUUID())), []);
  const own = must(await repo.findBySlug(await slugOf(mine.eventId)));
  assert.equal(own.length, 1);
  assert.equal(own[0].id, mine.eventId);
});

test('a revoked membership drops the event from the list and from slug lookup', async () => {
  const e = await makeEvent('live');
  const person = await memberOf(e.orgId, e.eventId, ['attendee']);
  const repo = new EventsRepository(person.supabase);
  assert.equal(must(await repo.listMine()).length, 1);
  await sql`delete from public.event_memberships where event_id = ${e.eventId} and user_id = ${person.userId}`;
  assert.deepEqual(must(await repo.listMine()), []);
  assert.deepEqual(must(await repo.findBySlug(await slugOf(e.eventId))), []);
});

test('two events with the same slug in different organisations are both returned, so the app can ask', async () => {
  const a = await makeEvent('live');
  const b = await makeEvent('live');
  const shared = 'shared-' + randomUUID().slice(0, 8);
  await sql`update public.events set slug = ${shared} where id in (${a.eventId}, ${b.eventId})`;
  const person = await signInWithCode();
  await addMembership(a.orgId, a.eventId, { userId: person.userId }, ['attendee']);
  await addMembership(b.orgId, b.eventId, { userId: person.userId }, ['attendee']);
  const found = must(await new EventsRepository(person.supabase).findBySlug(shared));
  assert.deepEqual(found.map((e) => e.organisationId).sort(), [a.orgId, b.orgId].sort());
});

test('an anonymous client reads no events at all', async () => {
  const e = await makeEvent('live');
  const repo = new EventsRepository(clientFor());
  assert.deepEqual(must(await repo.listMine()), []);
  assert.deepEqual(must(await repo.findBySlug(await slugOf(e.eventId))), []);
});

test('event colours come back as stored', async () => {
  const e = await makeEvent('live');
  await sql`update public.events set primary_colour = '#112233', accent_colour = '#aabbcc' where id = ${e.eventId}`;
  const person = await memberOf(e.orgId, e.eventId, ['speaker']);
  const [row] = must(await new EventsRepository(person.supabase).listMine());
  assert.equal(row.primaryColour, '#112233');
  assert.equal(row.accentColour, '#aabbcc');
});

test('listMyMemberships returns only the caller’s own rows, even where the database lets an organiser read all of them', async () => {
  const e = await makeEvent('live');
  const other = await makeEventIn(e.orgId, 'live');
  const organiser = await memberOf(e.orgId, e.eventId, ['organiser_editor']);
  await memberOf(other.orgId, other.eventId, ['attendee']);
  const mine = must(await new EventsRepository(organiser.supabase).listMyMemberships());
  assert.deepEqual(mine, [{ eventId: e.eventId, roles: ['organiser_editor'] }]);
});

test('an AAL2 organiser can read the other members of their event, yet listMyMemberships stays their own', async () => {
  const e = await makeEvent('live');
  await memberOf(e.orgId, e.eventId, ['attendee']);
  const viewer = await organiserAal2(e.orgId, e.eventId, ['organiser_viewer']);
  const all = await viewer.supabase.from('event_memberships').select('event_id, roles').eq('event_id', e.eventId);
  assert.ok((all.data ?? []).length >= 2, 'the database lets an organiser read every membership of the event');
  const mine = must(await new EventsRepository(viewer.supabase).listMyMemberships());
  assert.deepEqual(mine, [{ eventId: e.eventId, roles: ['organiser_viewer'] }]);
});

test('the shell’s gate is a convenience: an organiser at AAL1 is still denied by the database', async () => {
  const draft = await makeEvent('draft');
  const organiser = await memberOf(draft.orgId, draft.eventId, ['organiser_editor']); // signed in, no AAL2
  // The shell would never show this person organiser screens, but a client that skips it asks directly:
  assert.deepEqual(must(await new EventsRepository(organiser.supabase).listMine()), []);
  const write = await new LabelsRepository(organiser.supabase).saveOverride({ organisationId: draft.orgId, eventId: draft.eventId }, 'shell.signout', 'Leave');
  assert.equal(write.ok, false);
  // What the shell reads to choose a screen is only a hint: the person's own membership.
  assert.deepEqual(must(await new EventsRepository(organiser.supabase).listMyMemberships()), [{ eventId: draft.eventId, roles: ['organiser_editor'] }]);
});
