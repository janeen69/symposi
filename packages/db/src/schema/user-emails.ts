import { sql } from 'drizzle-orm';
import { index, pgPolicy, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';

// Additional (and primary) email addresses of an account. Addresses are normalised to
// lower case by a trigger and unique across ALL accounts. verified_at is set only by a
// privileged process after proof of ownership; clients can neither insert nor update it.
export const userEmails = pgTable(
  'user_emails',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('user_emails_email_key').on(t.email),
    index('user_emails_user_id_idx').on(t.userId),
    pgPolicy('user_emails_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('user_emails_insert_own', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`${t.userId} = (select auth.uid()) and ${t.verifiedAt} is null`,
    }),
    pgPolicy('user_emails_update_own', {
      for: 'update',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
      withCheck: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('user_emails_delete_own', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
  ],
).enableRLS();
