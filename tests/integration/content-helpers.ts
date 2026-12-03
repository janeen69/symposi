// Helpers shared by the content integration tests.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ContentRepository, type EventContent, type Result } from '@symposi/data-access';
import { clientFor, makeEvent, organiserAal2, sql, type Person } from './harness';

export const tag = () => randomUUID().slice(0, 8);
export type Scope = { organisationId: string; eventId: string };

/** Unwraps a successful Result, failing the test with the Result otherwise. */
export const must = <T>(r: Result<T>): T => { assert.ok(r.ok, JSON.stringify(r)); return r.value; };

/** A fresh live event with an AAL2 organiser editor and one published FAQ group (entries need one). */
export async function world() {
  const { orgId, eventId } = await makeEvent();
  const scope: Scope = { organisationId: orgId, eventId };
  const editor = await organiserAal2(orgId, eventId, ['organiser_editor']);
  const repo = new ContentRepository(editor.supabase);
  const group = await repo.createFaqGroup(scope, { title: 'Base group' }, { isPublished: true });
  assert.ok(group.ok);
  return { orgId, eventId, scope, editor, repo, groupId: group.value.id };
}

/** The ids of one list of an event's content, as seen by `p` (or an anonymous client). */
export async function ids(p: Person | null, eventId: string, key: keyof EventContent): Promise<string[]> {
  const res = await new ContentRepository(p ? p.supabase : clientFor()).listContent(eventId);
  assert.ok(res.ok, 'listContent succeeded');
  return (res.value[key] as { id: string }[]).map((r) => r.id);
}

export const exists = async (table: string, id: string) => (await sql`select 1 from public.${sql(table)} where id = ${id}`).length === 1;
