// specs/content/faq, venues and info-pages end to end, through the repository with real sessions.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { buildFaqTree } from '@symposi/content';
import { ContentRepository } from '@symposi/data-access';
import { cleanup, makeEvent, memberOf, organiserAal2, preflight, sql } from './harness';
import { exists, ids, must, world } from './content-helpers';

before(preflight);
after(cleanup);

// ------------------------------------------------------------------------------------ FAQ

test('an entry is visible to attendees only when it AND its group are published', async () => {
  const w = await world();                                   // base group: published
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const viewer = await organiserAal2(w.orgId, w.eventId, ['organiser_viewer']);
  const hidden = must(await w.repo.createFaqGroup(w.scope, { title: 'Not yet' }));                    // unpublished group
  const e1 = must(await w.repo.createFaqEntry(w.scope, { groupId: w.groupId, question: 'Published, group published', answerMd: 'A' }, { isPublished: true }));
  const e2 = must(await w.repo.createFaqEntry(w.scope, { groupId: w.groupId, question: 'Draft, group published', answerMd: 'A' }));
  const e3 = must(await w.repo.createFaqEntry(w.scope, { groupId: hidden.id, question: 'Published, group NOT published', answerMd: 'A' }, { isPublished: true }));

  assert.deepEqual((await ids(attendee, w.eventId, 'faqGroups')), [w.groupId], 'only the published group');
  assert.deepEqual((await ids(attendee, w.eventId, 'faqEntries')), [e1.id], 'a published entry in an unpublished group is hidden, and so is a draft entry');
  assert.deepEqual((await ids(viewer, w.eventId, 'faqEntries')).sort(), [e1.id, e2.id, e3.id].sort(), 'organisers see every entry');

  must(await w.repo.setPublished('faq_group', hidden.id, true));
  assert.deepEqual((await ids(attendee, w.eventId, 'faqEntries')).sort(), [e1.id, e3.id].sort(), 'publishing the group reveals its published entries');
  assert.ok(!(await ids(attendee, w.eventId, 'faqEntries')).includes(e2.id), 'but not the unpublished ones');
  must(await w.repo.setPublished('faq_group', hidden.id, false));
  assert.ok(!(await ids(attendee, w.eventId, 'faqEntries')).includes(e3.id), 'unpublishing the group hides its entries again at once');
});

test('the FAQ an attendee receives builds into groups with their entries in reading order', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const second = must(await w.repo.createFaqGroup(w.scope, { title: 'Second' }, { isPublished: true, sortOrder: 5 }));
  const empty = must(await w.repo.createFaqGroup(w.scope, { title: 'Empty' }, { isPublished: true, sortOrder: 9 }));
  const q = async (groupId: string, question: string, sortOrder: number) => must(await w.repo.createFaqEntry(w.scope, { groupId, question, answerMd: 'A' }, { isPublished: true, sortOrder })).id;
  const b = await q(w.groupId, 'B', 2);
  const a = await q(w.groupId, 'A', 1);
  const c = await q(second.id, 'C', 1);
  const content = must(await new ContentRepository(attendee.supabase).listContent(w.eventId));
  const tree = buildFaqTree(content.faqGroups, content.faqEntries);
  assert.deepEqual(tree.map((n) => [n.group.title, n.entries.map((e) => e.id)]), [['Base group', [a, b]], ['Second', [c]], ['Empty', []]]);
  void empty;
});

test('an entry moves between groups of its event, never to a group of another event', async () => {
  const w = await world();
  const other = await makeEvent();
  const otherEditor = await organiserAal2(other.orgId, other.eventId, ['organiser_editor']);
  const theirGroup = must(await new ContentRepository(otherEditor.supabase).createFaqGroup({ organisationId: other.orgId, eventId: other.eventId }, { title: 'Theirs' }, { isPublished: true }));
  const second = must(await w.repo.createFaqGroup(w.scope, { title: 'Second' }, { isPublished: true }));
  const entry = must(await w.repo.createFaqEntry(w.scope, { groupId: w.groupId, question: 'Move me', answerMd: 'A' }));

  assert.equal(must(await w.repo.updateFaqEntry(entry.id, { groupId: second.id })).groupId, second.id, 'moved within the event');
  const refused = await w.repo.updateFaqEntry(entry.id, { groupId: theirGroup.id });
  assert.equal(refused.ok, false, 'a group of another event is refused');
  assert.equal((await sql`select group_id from public.faq_entries where id = ${entry.id}`)[0].group_id, second.id, 'and the entry stayed put');
  assert.equal((await w.repo.createFaqEntry(w.scope, { groupId: theirGroup.id, question: 'Cross-event', answerMd: 'A' })).ok, false, 'nor can one be created there');
});

test('deleting a group deletes its entries and leaves other groups alone', async () => {
  const w = await world();
  const doomed = must(await w.repo.createFaqGroup(w.scope, { title: 'Doomed' }, { isPublished: true }));
  const inDoomed = must(await w.repo.createFaqEntry(w.scope, { groupId: doomed.id, question: 'Q1', answerMd: 'A' }));
  const inBase = must(await w.repo.createFaqEntry(w.scope, { groupId: w.groupId, question: 'Q2', answerMd: 'A' }));
  assert.deepEqual(await w.repo.deleteFaqGroup(doomed.id), { ok: true, value: { removed: true } });
  assert.equal(await exists('faq_entries', inDoomed.id), false, 'its entry is gone');
  assert.equal(await exists('faq_entries', inBase.id), true, 'other entries are untouched');
  assert.equal(await exists('faq_groups', w.groupId), true, 'other groups are untouched');
});

test('group titles are unique per event ignoring case and surrounding whitespace, but not across events', async () => {
  const w = await world();
  const other = await makeEvent();
  const otherEditor = await organiserAal2(other.orgId, other.eventId, ['organiser_editor']);
  must(await w.repo.createFaqGroup(w.scope, { title: 'In-Person' }));
  assert.deepEqual(await w.repo.createFaqGroup(w.scope, { title: 'in-person ' }), { ok: false, labelKey: 'content.error.duplicate' }, 'case and a trailing space');
  assert.deepEqual(await w.repo.createFaqGroup(w.scope, { title: ' IN-PERSON' }), { ok: false, labelKey: 'content.error.duplicate' }, 'case and a leading space');
  must(await w.repo.createFaqGroup(w.scope, { title: 'In-Person Parking' }));
  must(await new ContentRepository(otherEditor.supabase).createFaqGroup({ organisationId: other.orgId, eventId: other.eventId }, { title: 'In-Person' }));
  const rename = must(await w.repo.createFaqGroup(w.scope, { title: 'Temp' }));
  assert.deepEqual(await w.repo.updateFaqGroup(rename.id, { title: 'IN-PERSON' }), { ok: false, labelKey: 'content.error.duplicate' }, 'renaming into a duplicate');
});

// --------------------------------------------------------------------------------- venues

test('venue names are unique per event ignoring case and whitespace; address markup and line breaks are kept', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const address = '<b>Floor 2</b>\n450 Example Street\nChicago';
  const hall = must(await w.repo.createVenue(w.scope, { name: 'Main Hall', address, notesMd: 'Use the **side** door' }, { isPublished: true }));
  assert.deepEqual(await w.repo.createVenue(w.scope, { name: 'main hall ' }), { ok: false, labelKey: 'content.error.duplicate' });
  must(await w.repo.createVenue(w.scope, { name: 'Annex' }));
  const seen = must(await new ContentRepository(attendee.supabase).listContent(w.eventId)).venues.find((v) => v.id === hall.id);
  assert.equal(seen?.address, address, 'the address reaches the attendee exactly as typed: markup literal, line breaks kept');
  assert.equal(seen?.notesMd, 'Use the **side** door');
  assert.equal(must(await w.repo.updateVenue(hall.id, { address: null, notesMd: null })).address, null, 'optional fields can be cleared');
});

// ------------------------------------------------------------------------ information pages

test('page slugs are unique per event, can be renamed, and a freed slug can be reused', async () => {
  const w = await world();
  const other = await makeEvent();
  const otherEditor = await organiserAal2(other.orgId, other.eventId, ['organiser_editor']);
  const about = must(await w.repo.createInfoPage(w.scope, { slug: 'about', title: 'About', bodyMd: 'Welcome' }));
  assert.deepEqual(await w.repo.createInfoPage(w.scope, { slug: 'about', title: 'Again', bodyMd: 'x' }), { ok: false, labelKey: 'content.error.duplicate' });
  must(await new ContentRepository(otherEditor.supabase).createInfoPage({ organisationId: other.orgId, eventId: other.eventId }, { slug: 'about', title: 'About', bodyMd: 'x' }));
  must(await w.repo.createInfoPage(w.scope, { slug: 'wi-fi', title: 'Wi-Fi', bodyMd: 'x' }));

  assert.equal(must(await w.repo.updateInfoPage(about.id, { slug: 'about-the-event' })).slug, 'about-the-event', 'renamed');
  must(await w.repo.createInfoPage(w.scope, { slug: 'about', title: 'New about', bodyMd: 'x' }));
  assert.deepEqual(await w.repo.updateInfoPage(about.id, { slug: 'wi-fi' }), { ok: false, labelKey: 'content.error.duplicate' }, 'renaming onto a slug in use');
  assert.deepEqual(await w.repo.updateInfoPage(about.id, { slug: 'Bad Slug' }), { ok: false, labelKey: 'content.error.bad_slug' }, 'an invalid slug never reaches the database');
});

test('information pages: publish state and Markdown body round-trip to an attendee', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const body = '### Getting here\n\nTake the **red line**.\n\n- Bus 12\n- Taxi';
  const page = must(await w.repo.createInfoPage(w.scope, { slug: 'getting-here', title: 'Getting here', bodyMd: body }));
  assert.deepEqual(await ids(attendee, w.eventId, 'infoPages'), [], 'a draft page is not visible');
  must(await w.repo.setPublished('info_page', page.id, true));
  const seen = must(await new ContentRepository(attendee.supabase).listContent(w.eventId)).infoPages;
  assert.deepEqual(seen.map((p) => [p.slug, p.title, p.bodyMd]), [['getting-here', 'Getting here', body]]);
});
