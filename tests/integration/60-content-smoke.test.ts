import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ContentRepository } from '@symposi/data-access';
import { cleanup, makeEvent, memberOf, organiserAal2, preflight, sql } from './harness';

before(preflight);
after(cleanup);

test('smoke: an AAL2 editor creates and publishes a venue through the repository and an attendee reads it', async () => {
  const { orgId, eventId } = await makeEvent();
  const editor = await organiserAal2(orgId, eventId);
  const attendee = await memberOf(orgId, eventId, ['attendee']);
  const created = await new ContentRepository(editor.supabase).createVenue({ organisationId: orgId, eventId }, { name: 'Main Hall', address: '450 Example Street' });
  assert.ok(created.ok);
  assert.equal(created.value.isPublished, false, 'new content starts as a draft');

  const before = await new ContentRepository(attendee.supabase).listContent(eventId);
  assert.ok(before.ok);
  assert.deepEqual(before.value.venues, [], 'the attendee does not see a draft');

  assert.deepEqual(await new ContentRepository(editor.supabase).setPublished('venue', created.value.id, true), { ok: true, value: { id: created.value.id, isPublished: true } });
  const after = await new ContentRepository(attendee.supabase).listContent(eventId);
  assert.ok(after.ok);
  assert.deepEqual(after.value.venues.map((v) => [v.name, v.address]), [['Main Hall', '450 Example Street']]);

  const [row] = await sql`select updated_by from public.venues where id = ${created.value.id}`;
  assert.equal(row.updated_by, editor.userId, 'the editor is recorded');
});
