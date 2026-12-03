import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgPolicy, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { eventMemberships } from './event-memberships';
import { SPONSOR_ROLES, sqlList } from './enums';
import { events } from './events';
import { sponsors } from './sponsors';

// A person's role at a sponsor. The composite foreign key to event_memberships means the
// person must already be a member of the same event, and that removing their event
// membership removes this row too. Only organisers manage these rows.
export const sponsorMemberships = pgTable(
  'sponsor_memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    sponsorId: uuid('sponsor_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'sponsor_memberships_event_fk',
      columns: [t.organisationId, t.eventId],
      foreignColumns: [events.organisationId, events.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'sponsor_memberships_sponsor_fk',
      columns: [t.eventId, t.sponsorId],
      foreignColumns: [sponsors.eventId, sponsors.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'sponsor_memberships_event_membership_fk',
      columns: [t.eventId, t.userId],
      foreignColumns: [eventMemberships.eventId, eventMemberships.userId],
    }).onDelete('cascade'),
    unique('sponsor_memberships_sponsor_id_user_id_key').on(t.sponsorId, t.userId),
    index('sponsor_memberships_event_id_idx').on(t.eventId),
    index('sponsor_memberships_sponsor_id_idx').on(t.sponsorId),
    index('sponsor_memberships_user_id_idx').on(t.userId),
    index('sponsor_memberships_organisation_id_idx').on(t.organisationId),
    check('sponsor_memberships_role_check', sql`${t.role} in (${sql.raw(sqlList(SPONSOR_ROLES))})`),
    // Own row, rows of one's own sponsor, or any row of an event the caller organises.
    pgPolicy('sponsor_memberships_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) or private.is_sponsor_member(${t.sponsorId}) or private.is_organiser(${t.eventId})`,
    }),
    pgPolicy('sponsor_memberships_insert_organisers', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
    pgPolicy('sponsor_memberships_update_organisers', {
      for: 'update',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
      withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
    pgPolicy('sponsor_memberships_delete_organisers', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
  ],
).enableRLS();
