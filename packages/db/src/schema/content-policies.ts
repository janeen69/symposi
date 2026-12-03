// Shared building blocks for the four per-event content tables (faq_groups, faq_entries,
// venues, info_pages). One definition keeps their columns, constraints and policies identical.
import { sql, type SQL } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, check, foreignKey, index, integer, pgPolicy, timestamp, uuid,
} from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { events } from './events';

/** Columns every content table has. Spread first, then add the table's own columns. */
export const contentColumns = () => ({
  id: uuid('id').primaryKey().defaultRandom(),
  organisationId: uuid('organisation_id').notNull(),
  eventId: uuid('event_id').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(false),
  // Set by a trigger from the caller's identity; any client-supplied value is ignored.
  updatedBy: uuid('updated_by').references(() => authUsers.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

type ContentCols = { organisationId: AnyPgColumn; eventId: AnyPgColumn; sortOrder: AnyPgColumn; isPublished: AnyPgColumn };

/** Composite fk to the event (cascade), indexes on event and organisation, non-negative order. */
export const contentConstraints = (table: string, t: ContentCols) => [
  foreignKey({
    name: `${table}_event_fk`,
    columns: [t.organisationId, t.eventId],
    foreignColumns: [events.organisationId, events.id],
  }).onDelete('cascade'),
  index(`${table}_event_id_idx`).on(t.eventId),
  index(`${table}_organisation_id_idx`).on(t.organisationId),
  check(`${table}_sort_order_check`, sql`${t.sortOrder} >= 0`),
];

/** At least one non-whitespace character. (btrim strips only spaces, not newlines or tabs.) */
export const notBlank = (col: AnyPgColumn): SQL => sql`${col} ~ '[^[:space:]]'`;
export const maxChars = (col: AnyPgColumn, n: number): SQL => sql`char_length(${col}) <= ${sql.raw(String(n))}`;

/**
 * Policies for one content table.
 *  select: organisers (AAL2) read everything; anyone else reads PUBLISHED rows of events they
 *          can already see. The events subquery runs as the caller, so content follows event
 *          visibility exactly (published or live, membership). `alsoVisible` adds a parent check
 *          (an FAQ entry also needs a group the caller can see).
 *  insert, update, delete: organiser editors and owners (AAL2).
 */
export function contentPolicies(table: string, t: Pick<ContentCols, 'eventId' | 'isPublished'>, alsoVisible?: SQL) {
  const published = sql`${t.isPublished} and exists (select 1 from public.events e where e.id = ${t.eventId})`;
  const visible = alsoVisible ? sql`${published} and ${alsoVisible}` : published;
  const editor = sql`private.is_organiser(${t.eventId}, 'organiser_editor')`;
  return [
    pgPolicy(`${table}_select`, { for: 'select', to: authenticatedRole, using: sql`private.is_organiser(${t.eventId}) or (${visible})` }),
    pgPolicy(`${table}_insert`, { for: 'insert', to: authenticatedRole, withCheck: editor }),
    pgPolicy(`${table}_update`, { for: 'update', to: authenticatedRole, using: editor, withCheck: editor }),
    pgPolicy(`${table}_delete`, { for: 'delete', to: authenticatedRole, using: editor }),
  ];
}
