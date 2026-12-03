import { sql } from 'drizzle-orm';
import { foreignKey, index, pgPolicy, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';
import { events } from './events';

// Minimal anchor so sponsor memberships have a composite foreign-key target. Sponsor
// content (tiers, descriptions, logos, ...) is added by later changes.
export const sponsors = pgTable(
  'sponsors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'sponsors_event_fk',
      columns: [t.organisationId, t.eventId],
      foreignColumns: [events.organisationId, events.id],
    }).onDelete('cascade'),
    unique('sponsors_event_id_id_key').on(t.eventId, t.id),
    index('sponsors_event_id_idx').on(t.eventId),
    index('sponsors_organisation_id_idx').on(t.organisationId),
    pgPolicy('sponsors_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_event_member(${t.eventId}) or private.is_organiser(${t.eventId})`,
    }),
    pgPolicy('sponsors_insert_organisers', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
    pgPolicy('sponsors_update_organisers', {
      for: 'update',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
      withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
    pgPolicy('sponsors_delete_organisers', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
  ],
).enableRLS();
