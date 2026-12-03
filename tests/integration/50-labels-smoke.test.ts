import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { LabelsRepository } from '@symposi/data-access';
import { cleanup, makeEvent, organiserAal2, preflight, sql } from './harness';

before(preflight);
after(cleanup);

test('smoke: an AAL2 organiser editor saves one override through the repository', async () => {
  const { orgId, eventId } = await makeEvent();
  const editor = await organiserAal2(orgId, eventId);
  const saved = await new LabelsRepository(editor.supabase).saveOverride({ organisationId: orgId, eventId }, 'auth.error.generic', 'Oops, try again');
  assert.deepEqual(saved, { ok: true, value: { eventId, key: 'auth.error.generic', value: 'Oops, try again' } });
  const rows = await sql`select value, updated_by from public.event_labels where event_id = ${eventId}`;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].updated_by, editor.userId);
});
