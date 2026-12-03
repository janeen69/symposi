import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { attendeeTypes } from './attendee-types';
import { EVENT_ROLES, sqlList } from './enums';
import { events } from './events';

// Roles are per-event memberships, never user flags. user_id is null for attendees
// registered by email before they have an account; such rows grant no access until a
// privileged process links them via a VERIFIED email. When an auth user is deleted,
// user_id is nulled and anonymised_at is set (see the memberships migration).
export const eventMemberships = pgTable(
  'event_memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    userId: uuid('user_id').references(() => authUsers.id, { onDelete: 'set null' }),
    email: text('email'),
    roles: text('roles').array().notNull(),
    attendeeTypeId: uuid('attendee_type_id'),
    anonymisedAt: timestamp('anonymised_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'event_memberships_event_fk',
      columns: [t.organisationId, t.eventId],
      foreignColumns: [events.organisationId, events.id],
    }).onDelete('cascade'),
    // attendee_type_id is nullable (organisers need none); a NULL skips this check.
    foreignKey({
      name: 'event_memberships_attendee_type_fk',
      columns: [t.organisationId, t.attendeeTypeId],
      foreignColumns: [attendeeTypes.organisationId, attendeeTypes.id],
    }),
    // One membership per person per event; also the target of sponsor_memberships.
    // NULL user_id rows (unlinked) are distinct, so this does not limit them.
    unique('event_memberships_event_id_user_id_key').on(t.eventId, t.userId),
    // At most one unlinked row per email per event.
    uniqueIndex('event_memberships_event_unlinked_email_key')
      .on(t.eventId, sql`lower(${t.email})`)
      .where(sql`${t.userId} is null and ${t.email} is not null`),
    index('event_memberships_event_id_idx').on(t.eventId),
    index('event_memberships_user_id_idx').on(t.userId),
    index('event_memberships_organisation_id_idx').on(t.organisationId),
    index('event_memberships_email_idx').on(sql`lower(${t.email})`),
    check('event_memberships_roles_check', sql`cardinality(${t.roles}) > 0 and ${t.roles} <@ array[${sql.raw(sqlList(EVENT_ROLES))}]::text[]`),
    check('event_memberships_email_lower_check', sql`${t.email} = lower(${t.email})`),
    check(
      'event_memberships_identity_check',
      sql`${t.userId} is not null or ${t.email} is not null or ${t.anonymisedAt} is not null`,
    ),
    // Own row, or any row of an event the caller organises (AAL2).
    pgPolicy('event_memberships_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = (select auth.uid()) or private.is_organiser(${t.eventId})`,
    }),
    // Owners manage organiser roles; editors and owners manage attendee/speaker rows;
    // nobody manages their own membership (see private.can_manage_membership). Linking an
    // email-only row to an account on verification is done server-side, never by clients.
    pgPolicy('event_memberships_insert', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`private.can_manage_membership(${t.eventId}, ${t.roles}, ${t.userId})`,
    }),
    pgPolicy('event_memberships_update', {
      for: 'update',
      to: authenticatedRole,
      using: sql`private.can_manage_membership(${t.eventId}, ${t.roles}, ${t.userId})`,
      withCheck: sql`private.can_manage_membership(${t.eventId}, ${t.roles}, ${t.userId})`,
    }),
    pgPolicy('event_memberships_delete', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`private.can_manage_membership(${t.eventId}, ${t.roles}, ${t.userId})`,
    }),
  ],
).enableRLS();
