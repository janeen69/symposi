// specs/content/event-labels/spec.md with real sessions, through the repository and the loader.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { LabelsRepository } from '@symposi/data-access';
import { createEventLabelsLoader, type LabelRow, type LabelsCache } from '@symposi/labels';
import { addMembership, clientFor, cleanup, makeEvent, makeEventIn, memberOf, organiserAal2, preflight, signInWithCode, sql, type Person } from './harness';

before(preflight);
after(cleanup);

const KEY = 'auth.error.generic';
const KEY2 = 'auth.error.not_signed_in';
const repoOf = (p: Person) => new LabelsRepository(p.supabase);
const scope = (orgId: string, eventId: string) => ({ organisationId: orgId, eventId });
const rowsIn = (eventId: string) => sql`select key, value, updated_by from public.event_labels where event_id = ${eventId} order by key`;
const seed = (orgId: string, eventId: string, key: string, value: string) =>
  sql`insert into public.event_labels (organisation_id, event_id, key, value) values (${orgId}, ${eventId}, ${key}, ${value})`;
const list = async (p: Person, eventId: string) => {
  const r = await repoOf(p).listOverrides(eventId);
  assert.ok(r.ok, 'list succeeded');
  return r.value;
};

// -------------------------------------------------------- one override per event and key

test('an organiser editor saves an override, and saving again replaces it', async () => {
  const { orgId, eventId } = await makeEvent();
  const editor = await organiserAal2(orgId, eventId);
  assert.equal((await repoOf(editor).saveOverride(scope(orgId, eventId), KEY, 'First')).ok, true);
  assert.equal((await repoOf(editor).saveOverride(scope(orgId, eventId), KEY, 'Second')).ok, true);
  const rows = await rowsIn(eventId);
  assert.equal(rows.length, 1, 'still exactly one row');
  assert.equal(rows[0].value, 'Second');
});

test('the database itself rejects a malformed key, a blank value, an oversized value and a cross-organisation row', async () => {
  const { orgId, eventId } = await makeEvent();
  const other = await makeEvent();
  const editor = await organiserAal2(orgId, eventId);
  const insert = (row: Record<string, unknown>) => editor.supabase.from('event_labels').insert({ organisation_id: orgId, event_id: eventId, key: KEY, value: 'v', ...row });
  assert.equal((await insert({ key: 'Home Title' })).error?.code, '23514', 'malformed key');
  assert.equal((await insert({ key: 'home' })).error?.code, '23514', 'key with no group');
  assert.equal((await insert({ value: '   ' })).error?.code, '23514', 'blank value');
  assert.equal((await insert({ value: ' \n\t ' })).error?.code, '23514', 'whitespace-only value');
  assert.equal((await insert({ value: 'x'.repeat(2001) })).error?.code, '23514', 'oversized value');
  assert.equal((await insert({ organisation_id: other.orgId })).error?.code, '23503', 'organisation of another event');
  assert.equal((await rowsIn(eventId)).length, 0, 'nothing was stored');
});

// ------------------------------------------------------------ who may write

test('an owner resets an override and the attendee then sees the default again', async () => {
  const { orgId, eventId } = await makeEvent();
  const owner = await organiserAal2(orgId, eventId, ['organiser_owner']);
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  await repoOf(owner).saveOverride(scope(orgId, eventId), KEY, 'Custom');
  assert.deepEqual((await list(attendee, eventId)).map((r) => r.key), [KEY]);
  assert.deepEqual(await repoOf(owner).resetOverride(eventId, KEY), { ok: true, value: { removed: true } });
  assert.deepEqual(await list(attendee, eventId), []);
});

test('resetting a label that has no override is a harmless no-op', async () => {
  const { orgId, eventId } = await makeEvent();
  const owner = await organiserAal2(orgId, eventId, ['organiser_owner']);
  assert.deepEqual(await repoOf(owner).resetOverride(eventId, KEY), { ok: true, value: { removed: false } });
});

/**
 * `canSee`: whether the person can read the override. If they can, a denied reset is reported as
 * not_allowed. If they cannot (an AAL1 organiser, an organiser of another event), the repository
 * cannot tell "denied" from "nothing there" and reports a no-op; either way NOTHING is removed.
 */
async function assertCannotWrite(person: Person, orgId: string, eventId: string, why: string, canSee = true) {
  const save = await repoOf(person).saveOverride(scope(orgId, eventId), KEY2, 'Hijacked');
  assert.deepEqual(save, { ok: false, labelKey: 'labels.error.not_allowed' }, `${why}: save denied`);
  const reset = await repoOf(person).resetOverride(eventId, KEY);
  if (canSee) assert.deepEqual(reset, { ok: false, labelKey: 'labels.error.not_allowed' }, `${why}: reset denied`);
  else assert.ok(!(reset.ok && reset.value.removed), `${why}: nothing was removed`);
  const direct = await person.supabase.from('event_labels').update({ value: 'Hijacked' }).eq('event_id', eventId).select();
  assert.deepEqual(direct.data ?? [], [], `${why}: direct update changes nothing`);
  const direct2 = await person.supabase.from('event_labels').delete().eq('event_id', eventId).select();
  assert.deepEqual(direct2.data ?? [], [], `${why}: direct delete removes nothing`);
  const rows = await rowsIn(eventId);
  assert.deepEqual(rows.map((r) => r.value), ['Original'], `${why}: the stored wording is untouched`);
}

test('viewer, attendee, speaker and sponsor staff cannot write', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'Original');
  await assertCannotWrite(await organiserAal2(orgId, eventId, ['organiser_viewer']), orgId, eventId, 'viewer at AAL2');
  await assertCannotWrite(await memberOf(orgId, eventId, ['attendee']), orgId, eventId, 'attendee');
  await assertCannotWrite(await memberOf(orgId, eventId, ['speaker']), orgId, eventId, 'speaker');
  const staff = await memberOf(orgId, eventId, ['attendee']);
  await sql`insert into public.sponsors (id, organisation_id, event_id, name) values (gen_random_uuid(), ${orgId}, ${eventId}, 'S')`;
  const [{ id: sponsorId }] = await sql`select id from public.sponsors where event_id = ${eventId}`;
  await sql`insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role) values (${orgId}, ${eventId}, ${sponsorId}, ${staff.userId}, 'team_lead')`;
  await assertCannotWrite(staff, orgId, eventId, 'sponsor team lead');
});

test('an editor with only an AAL1 session cannot write', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'Original');
  await assertCannotWrite(await memberOf(orgId, eventId, ['organiser_editor']), orgId, eventId, 'editor at AAL1', false);
});

test('organisers of a sibling event or of another organisation cannot write', async () => {
  const mine = await makeEvent();
  const sibling = await makeEventIn(mine.orgId);
  const foreign = await makeEvent();
  await seed(mine.orgId, mine.eventId, KEY, 'Original');
  await assertCannotWrite(await organiserAal2(sibling.orgId, sibling.eventId, ['organiser_owner']), mine.orgId, mine.eventId, 'organiser of a sibling event', false);
  await assertCannotWrite(await organiserAal2(foreign.orgId, foreign.eventId, ['organiser_owner']), mine.orgId, mine.eventId, 'organiser of another organisation', false);
});

test('anonymous requests cannot write or read', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'Original');
  const anon = clientFor();
  const insert = await anon.from('event_labels').insert({ organisation_id: orgId, event_id: eventId, key: KEY2, value: 'x' });
  assert.ok(insert.error, 'insert refused');
  assert.deepEqual((await anon.from('event_labels').select('*')).data ?? [], [], 'nothing readable');
  assert.deepEqual((await rowsIn(eventId)).map((r) => r.key), [KEY], 'nothing changed');
});

// ------------------------------------------------------------ who may read

test('an attendee and a speaker of a live event read the complete set in one request', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'One');
  await seed(orgId, eventId, KEY2, 'Two');
  await seed(orgId, eventId, 'auth.mfa.enrol_required', 'Three');
  for (const role of ['attendee', 'speaker']) {
    const person = await memberOf(orgId, eventId, [role]);
    assert.deepEqual((await list(person, eventId)).map((r) => r.key), [KEY, KEY2, 'auth.mfa.enrol_required'], role);
  }
});

test('draft and archived events hide overrides from attendees but not from organisers', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'One');
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  const organiser = await organiserAal2(orgId, eventId, ['organiser_viewer']);
  for (const status of ['draft', 'archived']) {
    await sql`update public.events set status = ${status} where id = ${eventId}`;
    assert.deepEqual(await list(attendee, eventId), [], `attendee, ${status}`);
    assert.equal((await list(organiser, eventId)).length, 1, `organiser, ${status}`);
  }
  await sql`update public.events set status = 'published' where id = ${eventId}`;
  assert.equal((await list(attendee, eventId)).length, 1, 'published is visible again');
});

test('a sibling event, another organisation, a non-member and an organiser at AAL1 read nothing', async () => {
  const mine = await makeEvent();
  const sibling = await makeEventIn(mine.orgId);
  const foreign = await makeEvent();
  await seed(mine.orgId, mine.eventId, KEY, 'One');
  assert.deepEqual(await list(await memberOf(sibling.orgId, sibling.eventId, ['attendee']), mine.eventId), [], 'attendee of a sibling event');
  assert.deepEqual(await list(await memberOf(foreign.orgId, foreign.eventId, ['attendee']), mine.eventId), [], 'attendee of another organisation');
  assert.deepEqual(await list(await organiserAal2(foreign.orgId, foreign.eventId, ['organiser_owner']), mine.eventId), [], 'organiser of another organisation');
  assert.deepEqual(await list(await signInWithCode(), mine.eventId), [], 'signed-in non-member');
  assert.deepEqual(await list(await memberOf(mine.orgId, mine.eventId, ['organiser_owner']), mine.eventId), [], 'organiser at AAL1');
});

test('removing a membership removes access to overrides at once', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'One');
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  assert.equal((await list(attendee, eventId)).length, 1);
  await sql`delete from public.event_memberships where user_id = ${attendee.userId}`;
  assert.deepEqual(await list(attendee, eventId), []);
});

// ------------------------------------------------------------ provenance and lifecycle

test('the editor is recorded, a client-supplied editor is ignored, and key, event and organisation cannot change', async () => {
  const { orgId, eventId } = await makeEvent();
  const other = await makeEventIn(orgId);
  const owner = await organiserAal2(orgId, eventId, ['organiser_owner']);
  await addMembership(orgId, other.eventId, { userId: owner.userId }, ['organiser_owner']);
  const impostor = await signInWithCode();
  const insert = await owner.supabase.from('event_labels').insert({ organisation_id: orgId, event_id: eventId, key: KEY, value: 'v', updated_by: impostor.userId });
  assert.equal(insert.error, null);
  assert.equal((await rowsIn(eventId))[0].updated_by, owner.userId, 'the real caller, not the supplied value');

  const rename = await owner.supabase.from('event_labels').update({ key: KEY2 }).eq('event_id', eventId).eq('key', KEY);
  assert.equal(rename.error?.code, '42501', 'key cannot change');
  const move = await owner.supabase.from('event_labels').update({ event_id: other.eventId }).eq('event_id', eventId).eq('key', KEY);
  assert.equal(move.error?.code, '42501', 'an owner of two events cannot move it');
  assert.equal((await rowsIn(eventId)).length, 1);
});

test('deleting the editing account keeps the wording, and deleting the event deletes it', async () => {
  const { orgId, eventId } = await makeEvent();
  const editor = await organiserAal2(orgId, eventId);
  await repoOf(editor).saveOverride(scope(orgId, eventId), KEY, 'Kept');
  await sql`delete from auth.users where id = ${editor.userId}`;
  const rows = await rowsIn(eventId);
  assert.equal(rows[0].value, 'Kept');
  assert.equal(rows[0].updated_by, null);
  await sql`delete from public.events where id = ${eventId}`;
  assert.equal((await rowsIn(eventId)).length, 0);
});

// ------------------------------------------------------------ offline: the loader and its cache

function memoryCache() {
  const store = new Map<string, LabelRow[]>();
  const cache: LabelsCache = { read: async (id) => store.get(id) ?? null, write: async (id, rows) => void store.set(id, rows) };
  return { cache, store };
}
const fetcher = (person: Person, eventId: string) => async () => {
  const r = await repoOf(person).listOverrides(eventId);
  if (!r.ok) throw new Error(r.labelKey);
  return r.value;
};
const text = (t: unknown, path: string) => path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], t);

test('an attendee loads the event translation; offline it keeps the cached wording; a reset replaces the cache wholesale', async () => {
  const { orgId, eventId } = await makeEvent();
  const owner = await organiserAal2(orgId, eventId, ['organiser_owner']);
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  const repo = repoOf(owner);
  await repo.saveOverride(scope(orgId, eventId), KEY, 'Custom generic');
  await repo.saveOverride(scope(orgId, eventId), KEY2, 'Custom sign-in');

  const { cache } = memoryCache();
  const online = createEventLabelsLoader({ eventId, cache, fetchOverrides: fetcher(attendee, eventId) });
  const first = await online.getTranslation('en');
  assert.equal(online.source, 'network');
  assert.equal(text(first, KEY), 'Custom generic');
  assert.equal(text(first, 'auth.error.code_invalid'), 'That code is not valid or has expired. Check it and try again.', 'untouched keys keep defaults');

  const offline = () => createEventLabelsLoader({ eventId, cache, fetchOverrides: async () => { throw new TypeError('Failed to fetch'); } });
  const cached = offline();
  assert.equal(text(await cached.getTranslation('en'), KEY), 'Custom generic');
  assert.equal(cached.source, 'cache');

  await repo.resetOverride(eventId, KEY);                                   // an organiser resets one label
  await online.getTranslation('en');                                         // the attendee's next successful pull
  const afterReset = offline();
  const t = await afterReset.getTranslation('en');
  assert.equal(text(t, KEY), 'Something went wrong. Please try again.', 'the reset label is back to its default from the replaced cache');
  assert.equal(text(t, KEY2), 'Custom sign-in', 'the other override is still cached');
});

test('after access is revoked the next pull is empty, so the replaced cache holds nothing', async () => {
  const { orgId, eventId } = await makeEvent();
  await seed(orgId, eventId, KEY, 'Custom');
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  const { cache, store } = memoryCache();
  const loader = createEventLabelsLoader({ eventId, cache, fetchOverrides: fetcher(attendee, eventId) });
  await loader.getTranslation('en');
  assert.equal(store.get(eventId)?.length, 1);
  await sql`delete from public.event_memberships where user_id = ${attendee.userId}`;
  const t = await loader.getTranslation('en');
  assert.equal(loader.source, 'network');
  assert.deepEqual(store.get(eventId), [], 'the cache was replaced with the empty result');
  assert.equal(text(t, KEY), 'Something went wrong. Please try again.', 'wording of the event is no longer shown');
});
