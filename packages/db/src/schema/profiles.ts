import { sql } from 'drizzle-orm';
import { check, jsonb, pgPolicy, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';

// One global profile per person (not per event or organisation). Public fields only;
// private fields live in profile_private so each table has simple row-level policies.
// Rows are created by a trigger on auth.users (see the identity triggers migration).
export const profiles = pgTable(
  'profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    displayName: text('display_name'),
    jobTitle: text('job_title'),
    company: text('company'),
    bio: text('bio'),
    linkedinHandle: text('linkedin_handle'),
    avatarPath: text('avatar_path'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Storage object path only.
    check('profiles_avatar_path_check', sql`${t.avatarPath} ~ '^[A-Za-z0-9_./-]+$' and char_length(${t.avatarPath}) <= 500`),
    pgPolicy('profiles_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) or private.shares_visible_event(${t.userId})`,
    }),
    pgPolicy('profiles_insert_own', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('profiles_update_own', {
      for: 'update',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
      withCheck: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('profiles_delete_own', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
  ],
).enableRLS();

// Private fields (preferences). Readable and writable by the owner only: not by other
// attendees and not by organisers.
export const profilePrivate = pgTable(
  'profile_private',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    preferences: jsonb('preferences').notNull().default(sql`'{}'::jsonb`),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    pgPolicy('profile_private_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('profile_private_insert_own', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('profile_private_update_own', {
      for: 'update',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
      withCheck: sql`${t.userId} = (select auth.uid())`,
    }),
    pgPolicy('profile_private_delete_own', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid())`,
    }),
  ],
).enableRLS();
