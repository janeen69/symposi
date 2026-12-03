import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgPolicy, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { events } from './events';

// Per-event replacement wording for a label. Defaults live in code (packages/domain); this
// table holds ONLY overrides, so no row means "use the default". The database accepts any
// well-formed key so older and newer app versions can coexist; the repository rejects keys
// the registry does not know. The key pattern and limits are mirrored in packages/domain and
// a unit test compares them with this migration.
export const eventLabels = pgTable(
  'event_labels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    key: text('key').notNull(),
    value: text('value').notNull(),
    // Set by a trigger from the caller's identity; any client-supplied value is ignored.
    updatedBy: uuid('updated_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'event_labels_event_fk',
      columns: [t.organisationId, t.eventId],
      foreignColumns: [events.organisationId, events.id],
    }).onDelete('cascade'),
    // One override per event and key; also the index for "all overrides of one event".
    unique('event_labels_event_id_key_key').on(t.eventId, t.key),
    index('event_labels_organisation_id_idx').on(t.organisationId),
    // namespace.group.name, lower case with underscores. [.] rather than an escaped dot so the
    // pattern survives JavaScript template literals unchanged.
    check('event_labels_key_check', sql`${t.key} ~ '^[a-z][a-z0-9_]*([.][a-z][a-z0-9_]*)+$' and char_length(${t.key}) <= 100`),
    // At least one non-whitespace character (btrim only strips spaces, not newlines or tabs).
    check('event_labels_value_check', sql`${t.value} ~ '[^[:space:]]' and char_length(${t.value}) <= 2000`),

    // Read what the caller may already see of the event, evaluated as the caller: labels follow
    // event visibility exactly (organisers at AAL2 at any status; attendees and speakers while
    // the event is published or live).
    pgPolicy('event_labels_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`exists (select 1 from public.events e where e.id = ${t.eventId})`,
    }),
    pgPolicy('event_labels_insert', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
    pgPolicy('event_labels_update', {
      for: 'update',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
      withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
    pgPolicy('event_labels_delete', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`,
    }),
  ],
).enableRLS();
