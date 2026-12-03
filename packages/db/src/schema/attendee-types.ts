import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';
import { organisations } from './organisations';

// Organiser-managed list (Delegate, VIP, ...), seeded per organisation.
export const attendeeTypes = pgTable(
  'attendee_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('attendee_types_organisation_id_id_key').on(t.organisationId, t.id),
    unique('attendee_types_organisation_id_name_key').on(t.organisationId, t.name),
    index('attendee_types_organisation_id_idx').on(t.organisationId),
    pgPolicy('attendee_types_select_members', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_org_member(${t.organisationId})`,
    }),
    pgPolicy('attendee_types_insert_organisers', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`private.is_org_organiser(${t.organisationId})`,
    }),
    pgPolicy('attendee_types_update_organisers', {
      for: 'update',
      to: authenticatedRole,
      using: sql`private.is_org_organiser(${t.organisationId})`,
      withCheck: sql`private.is_org_organiser(${t.organisationId})`,
    }),
    // A type still referenced by a membership cannot be deleted (foreign key).
    pgPolicy('attendee_types_delete_organisers', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`private.is_org_organiser(${t.organisationId})`,
    }),
  ],
).enableRLS();
