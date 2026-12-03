import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { EVENT_ROLES, EVENT_STATUSES, SPONSOR_ROLES } from './index';

// Reads the committed migrations (the source of truth for the database) and compares
// the values inside named CHECK constraints with the constants the apps use.
const migrationsDir = join(__dirname, '../../../supabase/migrations');
const sql = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
  .join('\n');

function checkValues(constraint: string): string[] {
  const match = sql.match(new RegExp(`CONSTRAINT "${constraint}" CHECK \\(([^\\n]*)\\)`));
  assert.ok(match, `constraint ${constraint} not found in migrations`);
  return [...match[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

const sorted = (values: readonly string[]) => [...values].sort();

test('event status constants match the database CHECK constraint', () => {
  assert.deepEqual(sorted(checkValues('events_status_check')), sorted(EVENT_STATUSES));
});

test('event role constants match the database CHECK constraint', () => {
  assert.deepEqual(sorted(checkValues('event_memberships_roles_check')), sorted(EVENT_ROLES));
});

test('sponsor role constants match the database CHECK constraint', () => {
  assert.deepEqual(sorted(checkValues('sponsor_memberships_role_check')), sorted(SPONSOR_ROLES));
});
