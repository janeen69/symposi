import { pgPolicy, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';
import { sql } from 'drizzle-orm';

// The tenant. Created and changed only by privileged processes (platform repo / Edge
// Functions), so there are deliberately no insert, update or delete policies.
export const organisations = pgTable(
  'organisations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique('organisations_slug_key'),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    pgPolicy('organisations_select_members', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_org_member(${t.id})`,
    }),
  ],
).enableRLS();
