// A person's private bookmarks of sessions. One row per person and session (the natural key), so adding
// is an idempotent upsert and removing a delete by key: a write replayed from the offline outbox is harmless.
// Only the owner can read, add or remove a row; nobody else can read it, organisers included. There is no
// update policy because a row never changes.
import { sql } from 'drizzle-orm';
import { foreignKey, index, pgPolicy, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { events } from './events';
import { sessions } from './schedule';

export const bookmarks = pgTable(
  'bookmarks',
  {
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    userId: uuid('user_id').notNull().default(sql`auth.uid()`).references(() => authUsers.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'bookmarks_pkey', columns: [t.userId, t.sessionId] }),
    foreignKey({ name: 'bookmarks_event_fk', columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
    // The session must belong to the same event as the bookmark.
    foreignKey({ name: 'bookmarks_session_fk', columns: [t.eventId, t.sessionId], foreignColumns: [sessions.eventId, sessions.id] }).onDelete('cascade'),
    index('bookmarks_event_user_idx').on(t.eventId, t.userId),
    index('bookmarks_organisation_id_idx').on(t.organisationId),
    // Both subqueries run as the caller: the event and the session must be ones the caller can read.
    pgPolicy('bookmarks_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) and exists (select 1 from public.events e where e.id = ${t.eventId})`,
    }),
    pgPolicy('bookmarks_insert', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`${t.userId} = (select auth.uid()) and exists (select 1 from public.sessions s where s.id = ${t.sessionId} and s.event_id = ${t.eventId})`,
    }),
    pgPolicy('bookmarks_delete', { for: 'delete', to: authenticatedRole, using: sql`${t.userId} = (select auth.uid())` }),
  ],
).enableRLS();
