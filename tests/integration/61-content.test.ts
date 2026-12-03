// specs/content/event-content/spec.md with real sessions, through the repository, for ALL FOUR content types.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ContentRepository, type EventContent, type Result } from '@symposi/data-access';
import { clientFor, cleanup, makeEvent, makeEventIn, memberOf, organiserAal2, preflight, sql, type Person } from './harness';
import { exists, ids, must, tag, world, type Scope } from './content-helpers';

before(preflight);
after(cleanup);

type Made = Result<{ id: string }>;

type Kind = {
  name: string;
  table: string;
  key: keyof EventContent;
  create: (r: ContentRepository, s: Scope, groupId: string, opts?: { isPublished?: boolean }) => Promise<Made>;
  update: (r: ContentRepository, id: string) => Promise<Result<unknown>>;
  remove: (r: ContentRepository, id: string) => Promise<Result<{ removed: boolean }>>;
  kind: 'faq_group' | 'faq_entry' | 'venue' | 'info_page';
};

const KINDS: Kind[] = [
  { name: 'FAQ group', table: 'faq_groups', key: 'faqGroups', kind: 'faq_group',
    create: (r, s, _g, o) => r.createFaqGroup(s, { title: `Group ${tag()}` }, o), update: (r, id) => r.updateFaqGroup(id, { title: `Renamed ${tag()}` }), remove: (r, id) => r.deleteFaqGroup(id) },
  { name: 'FAQ entry', table: 'faq_entries', key: 'faqEntries', kind: 'faq_entry',
    create: (r, s, g, o) => r.createFaqEntry(s, { groupId: g, question: `Question ${tag()}`, answerMd: 'Answer' }, o), update: (r, id) => r.updateFaqEntry(id, { question: `Changed ${tag()}` }), remove: (r, id) => r.deleteFaqEntry(id) },
  { name: 'venue', table: 'venues', key: 'venues', kind: 'venue',
    create: (r, s, _g, o) => r.createVenue(s, { name: `Venue ${tag()}` }, o), update: (r, id) => r.updateVenue(id, { name: `Renamed ${tag()}` }), remove: (r, id) => r.deleteVenue(id) },
  { name: 'information page', table: 'info_pages', key: 'infoPages', kind: 'info_page',
    create: (r, s, _g, o) => r.createInfoPage(s, { slug: `page-${tag()}`, title: 'Title', bodyMd: 'Body' }, o), update: (r, id) => r.updateInfoPage(id, { title: `Changed ${tag()}` }), remove: (r, id) => r.deleteInfoPage(id) },
];

// ------------------------------------------------------------ publishing and what attendees see

test('every content type starts as a draft, is hidden from attendees, then shown when published and hidden again when unpublished', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  for (const k of KINDS) {
    const row = must(await k.create(w.repo, w.scope, w.groupId));
    assert.equal(await sql`select is_published from public.${sql(k.table)} where id = ${row.id}`.then((r) => r[0].is_published), false, `${k.name}: starts unpublished`);
    assert.ok(!(await ids(attendee, w.eventId, k.key)).includes(row.id), `${k.name}: a draft is hidden`);
    assert.ok((await ids(w.editor, w.eventId, k.key)).includes(row.id), `${k.name}: the editor still sees it`);
    must(await w.repo.setPublished(k.kind, row.id, true));
    assert.ok((await ids(attendee, w.eventId, k.key)).includes(row.id), `${k.name}: published is visible`);
    must(await w.repo.setPublished(k.kind, row.id, false));
    assert.ok(!(await ids(attendee, w.eventId, k.key)).includes(row.id), `${k.name}: unpublishing hides it at once`);
  }
});

// ------------------------------------------------------------------------------- who writes

test('viewers, attendees, speakers, sponsor staff, AAL1 editors, other events and organisations and anonymous cannot write, and nothing changes', async () => {
  const w = await world();
  const sibling = await makeEventIn(w.orgId);
  const foreign = await makeEvent();
  const staff = await memberOf(w.orgId, w.eventId, ['attendee']);
  const [{ id: sponsorId }] = await sql`insert into public.sponsors (id, organisation_id, event_id, name) values (gen_random_uuid(), ${w.orgId}, ${w.eventId}, 'S') returning id`;
  await sql`insert into public.sponsor_memberships (organisation_id, event_id, sponsor_id, user_id, role) values (${w.orgId}, ${w.eventId}, ${sponsorId}, ${staff.userId}, 'team_lead')`;

  const actors: [string, Person | null, boolean][] = [
    ['organiser viewer (AAL2)', await organiserAal2(w.orgId, w.eventId, ['organiser_viewer']), true],
    ['attendee', await memberOf(w.orgId, w.eventId, ['attendee']), true],
    ['speaker', await memberOf(w.orgId, w.eventId, ['speaker']), true],
    ['sponsor team lead', staff, true],
    ['editor at AAL1', await memberOf(w.orgId, w.eventId, ['organiser_editor']), false],
    ['organiser of a sibling event', await organiserAal2(sibling.orgId, sibling.eventId, ['organiser_owner']), false],
    ['organiser of another organisation', await organiserAal2(foreign.orgId, foreign.eventId, ['organiser_owner']), false],
    ['anonymous', null, false],
  ];

  for (const k of KINDS) {
    const row = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true }));
    for (const [who, person, canSee] of actors) {
      const repo = new ContentRepository(person ? person.supabase : clientFor());
      assert.deepEqual(await k.create(repo, w.scope, w.groupId), { ok: false, labelKey: 'content.error.not_allowed' }, `${k.name}: ${who} cannot create`);
      assert.deepEqual(await k.update(repo, row.id), { ok: false, labelKey: 'content.error.not_allowed' }, `${k.name}: ${who} cannot update`);
      assert.deepEqual(await repo.setPublished(k.kind, row.id, false), { ok: false, labelKey: 'content.error.not_allowed' }, `${k.name}: ${who} cannot unpublish`);
      const del = await k.remove(repo, row.id);
      if (canSee) assert.deepEqual(del, { ok: false, labelKey: 'content.error.not_allowed' }, `${k.name}: ${who} cannot delete`);
      else assert.ok(!(del.ok && del.value.removed), `${k.name}: ${who} removed nothing`);
      assert.ok(await exists(k.table, row.id), `${k.name}: the row survived ${who}`);
    }
    const [stored] = await sql`select is_published from public.${sql(k.table)} where id = ${row.id}`;
    assert.equal(stored.is_published, true, `${k.name}: still published`);
    const count = await sql`select count(*)::int as n from public.${sql(k.table)} where event_id = ${w.eventId}`;
    assert.equal(count[0].n, k.kind === 'faq_group' ? 2 : 1, `${k.name}: no extra rows appeared`);
  }
});

test('an editor and an owner at AAL2 can create, change and delete', async () => {
  const w = await world();
  const owner = await organiserAal2(w.orgId, w.eventId, ['organiser_owner']);
  const ownerRepo = new ContentRepository(owner.supabase);
  for (const k of KINDS) {
    const row = must(await k.create(w.repo, w.scope, w.groupId));
    must(await k.update(w.repo, row.id));
    must(await k.update(ownerRepo, row.id));
    assert.deepEqual(await k.remove(ownerRepo, row.id), { ok: true, value: { removed: true } }, `${k.name}: an owner deletes`);
    assert.ok(!(await exists(k.table, row.id)));
  }
});

// -------------------------------------------------------------------------------- who reads

test('attendees and speakers read only published rows; organiser viewers read drafts; AAL1 organisers, other events and organisations, non-members and anonymous read nothing', async () => {
  const w = await world();
  const sibling = await makeEventIn(w.orgId);
  const foreign = await makeEvent();
  const published: Record<string, string> = {};
  const draft: Record<string, string> = {};
  for (const k of KINDS) {
    published[k.name] = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true })).id;
    draft[k.name] = must(await k.create(w.repo, w.scope, w.groupId)).id;
  }
  const viewer = await organiserAal2(w.orgId, w.eventId, ['organiser_viewer']);
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const speaker = await memberOf(w.orgId, w.eventId, ['speaker']);
  const aal1 = await memberOf(w.orgId, w.eventId, ['organiser_owner']);
  const siblingAttendee = await memberOf(sibling.orgId, sibling.eventId, ['attendee']);
  const foreignAttendee = await memberOf(foreign.orgId, foreign.eventId, ['attendee']);
  const foreignOrganiser = await organiserAal2(foreign.orgId, foreign.eventId, ['organiser_owner']);
  const stranger = await memberOf(foreign.orgId, foreign.eventId, ['attendee']);
  await sql`delete from public.event_memberships where user_id = ${stranger.userId}`; // signed in, member of nothing

  for (const k of KINDS) {
    for (const p of [attendee, speaker]) {
      const seen = await ids(p, w.eventId, k.key);
      assert.ok(seen.includes(published[k.name]) && !seen.includes(draft[k.name]), `${k.name}: members see exactly the published row`);
    }
    const organiser = await ids(viewer, w.eventId, k.key);
    assert.ok(organiser.includes(published[k.name]) && organiser.includes(draft[k.name]), `${k.name}: an organiser viewer (AAL2) sees drafts too`);
    for (const [who, p] of [['an organiser at AAL1', aal1], ['an attendee of a sibling event', siblingAttendee], ['an attendee of another organisation', foreignAttendee], ['an organiser of another organisation', foreignOrganiser], ['a signed-in non-member', stranger], ['an anonymous request', null]] as const) {
      assert.deepEqual(await ids(p, w.eventId, k.key), [], `${k.name}: ${who} reads nothing`);
    }
  }
});

test('draft and archived events show nothing to attendees but everything to organisers', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const viewer = await organiserAal2(w.orgId, w.eventId, ['organiser_viewer']);
  const made: Record<string, string> = {};
  for (const k of KINDS) made[k.name] = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true })).id;
  for (const status of ['draft', 'archived']) {
    await sql`update public.events set status = ${status} where id = ${w.eventId}`;
    for (const k of KINDS) {
      assert.deepEqual(await ids(attendee, w.eventId, k.key), [], `${k.name}: hidden from attendees while ${status}`);
      assert.ok((await ids(viewer, w.eventId, k.key)).includes(made[k.name]), `${k.name}: still visible to organisers while ${status}`);
    }
  }
  await sql`update public.events set status = 'published' where id = ${w.eventId}`;
  for (const k of KINDS) assert.ok((await ids(attendee, w.eventId, k.key)).includes(made[k.name]), `${k.name}: visible again once published`);
});

test('removing a membership removes access to all content at once', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  for (const k of KINDS) must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true }));
  assert.ok((await ids(attendee, w.eventId, 'venues')).length === 1);
  await sql`delete from public.event_memberships where user_id = ${attendee.userId}`;
  const res = await new ContentRepository(attendee.supabase).listContent(w.eventId);
  assert.deepEqual(res, { ok: true, value: { faqGroups: [], faqEntries: [], venues: [], infoPages: [] } });
});

// ----------------------------------------------------------------------------------- order

test('reordering changes the order readers receive, and ties are returned deterministically', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  for (const k of KINDS) {
    const a = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true })).id;
    const b = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true })).id;
    const only = async () => (await ids(attendee, w.eventId, k.key)).filter((id) => id === a || id === b);
    must(await w.repo.reorder(k.kind, w.eventId, [b, a]));
    assert.deepEqual(await only(), [b, a], `${k.name}: reordered`);
    must(await w.repo.reorder(k.kind, w.eventId, [a, b]));
    assert.deepEqual(await only(), [a, b], `${k.name}: reordered back`);
    await sql`update public.${sql(k.table)} set sort_order = 7 where id in ${sql([a, b])}`;
    const first = await only();
    for (let i = 0; i < 3; i++) assert.deepEqual(await only(), first, `${k.name}: equal sort orders come back in the same order every time`);
  }
});

test('a reorder naming a row of another event is refused and changes nothing', async () => {
  const w = await world();
  const other = await makeEventIn(w.orgId);
  const otherEditor = await organiserAal2(other.orgId, other.eventId, ['organiser_editor']);
  const theirs = must(await new ContentRepository(otherEditor.supabase).createVenue({ organisationId: other.orgId, eventId: other.eventId }, { name: 'Theirs' }, { sortOrder: 4 }));
  const mine = must(await w.repo.createVenue(w.scope, { name: 'Mine' }));
  assert.deepEqual(await w.repo.reorder('venue', w.eventId, [mine.id, theirs.id]), { ok: false, labelKey: 'content.error.not_allowed' });
  const [row] = await sql`select sort_order from public.venues where id = ${theirs.id}`;
  assert.equal(row.sort_order, 4, 'the other event’s row was not touched');
});

// ---------------------------------------------------------------------- provenance, lifecycle

test('the editor is recorded, a client-supplied editor is ignored, and a row cannot move to another event', async () => {
  const w = await world();
  const impostor = await organiserAal2(w.orgId, w.eventId, ['organiser_owner']);
  const other = await makeEventIn(w.orgId);
  await sql`insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (${w.orgId}, ${other.eventId}, ${w.editor.userId}, array['organiser_owner'])`;
  for (const k of KINDS) {
    const row = must(await k.create(w.repo, w.scope, w.groupId));
    const forged = await w.editor.supabase.from(k.table).update({ updated_by: impostor.userId, sort_order: 9 }).eq('id', row.id).select('updated_by');
    assert.equal(forged.error, null, `${k.name}: the update itself succeeds`);
    assert.equal((await sql`select updated_by from public.${sql(k.table)} where id = ${row.id}`)[0].updated_by, w.editor.userId, `${k.name}: the stored editor is the real caller`);
    const moved = await w.editor.supabase.from(k.table).update({ event_id: other.eventId }).eq('id', row.id);
    assert.equal(moved.error?.code, '42501', `${k.name}: a row cannot move to another event`);
  }
});

test('deleting the editing account keeps the content, and deleting the event deletes it', async () => {
  const w = await world();
  const made: Record<string, string> = {};
  for (const k of KINDS) made[k.name] = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true })).id;
  await sql`delete from auth.users where id = ${w.editor.userId}`;
  for (const k of KINDS) {
    const [row] = await sql`select updated_by from public.${sql(k.table)} where id = ${made[k.name]}`;
    assert.ok(row, `${k.name}: the row stays`);
    assert.equal(row.updated_by, null, `${k.name}: the editor is cleared`);
  }
  await sql`delete from public.events where id = ${w.eventId}`;
  for (const k of KINDS) assert.equal(await exists(k.table, made[k.name]), false, `${k.name}: deleted with the event`);
});

// ------------------------------------------------------------------- the complete set, offline

test('a pull returns every published row of every type in one set; a cached set survives offline; the next pull replaces it', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const made: Record<string, string> = {};
  for (const k of KINDS) made[k.name] = must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true })).id;
  const reader = new ContentRepository(attendee.supabase);

  const first = must(await reader.listContent(w.eventId));
  for (const k of KINDS) assert.ok((first[k.key] as { id: string }[]).some((r) => r.id === made[k.name]), `${k.name}: in the first pull`);
  const cache: EventContent = structuredClone(first); // what the offline layer keeps

  must(await w.repo.setPublished('venue', made['venue'], false));
  must(await w.repo.deleteInfoPage(made['information page']));
  assert.ok(cache.venues.some((v) => v.id === made['venue']), 'offline the cached set still shows the old rows');

  const second = must(await reader.listContent(w.eventId));
  assert.ok(!second.venues.some((v) => v.id === made['venue']), 'an unpublished row is gone from the next pull');
  assert.ok(!second.infoPages.some((p) => p.id === made['information page']), 'a deleted row is gone from the next pull');
  assert.ok(second.faqGroups.length >= 1 && second.faqEntries.length === 1, 'the rest is still there');
});

test('after access is revoked the next pull is empty, so a replaced cache holds nothing', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  for (const k of KINDS) must(await k.create(w.repo, w.scope, w.groupId, { isPublished: true }));
  const reader = new ContentRepository(attendee.supabase);
  assert.ok(must(await reader.listContent(w.eventId)).venues.length > 0);
  await sql`delete from public.event_memberships where user_id = ${attendee.userId}`;
  assert.deepEqual(must(await reader.listContent(w.eventId)), { faqGroups: [], faqEntries: [], venues: [], infoPages: [] });
});
