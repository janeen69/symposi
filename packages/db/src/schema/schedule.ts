// The schedule: organiser-managed lists (tracks, rooms, session types), speakers, sessions and
// the ordered link between them. Every table is per event (composite fk to the event) and follows
// the content tables' rules: organisers (AAL2) read everything, editors and owners write, everyone
// else reads what is published in an event they can already see.
//
// Not declared here, because Drizzle cannot express them: the foreign keys from sessions to
// rooms/tracks/session_types and from rooms to venues use ON DELETE SET NULL (column), so deleting
// a list row clears only that link and never the event_id. They are added in the hand-written
// migration `schedule_links`.
import { sql, type SQL } from 'drizzle-orm';
import { check, foreignKey, index, integer, pgPolicy, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { FEEDBACK_CODE_ALPHABET, FEEDBACK_CODE_LENGTH, SCHEDULE_LIMITS } from '@symposi/domain';
import { contentColumns, contentConstraints, contentPolicies, maxChars, notBlank } from './content-policies';
import { events } from './events';

/** Letter case and surrounding whitespace (including tabs and line breaks) do not make a name different. */
const normalised = (col: AnyPgColumn): SQL => sql`lower(btrim(${col}, ' ' || chr(9) || chr(10) || chr(13)))`;

/** Columns of a list row: a content row without a publish state (names are visible with the event). */
const listColumns = () => {
  const { isPublished: _isPublished, ...rest } = contentColumns();
  return rest;
};

type ListCols = { organisationId: AnyPgColumn; eventId: AnyPgColumn; sortOrder: AnyPgColumn; name: AnyPgColumn; id: AnyPgColumn };

function listTable<N extends string>(table: N) {
  return {
    constraints: (t: ListCols) => [
      foreignKey({ name: `${table}_event_fk`, columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
      index(`${table}_event_id_idx`).on(t.eventId),
      index(`${table}_organisation_id_idx`).on(t.organisationId),
      check(`${table}_sort_order_check`, sql`${t.sortOrder} >= 0`),
      unique(`${table}_event_id_id_key`).on(t.eventId, t.id),
      uniqueIndex(`${table}_event_name_key`).on(t.eventId, normalised(t.name)),
      check(`${table}_name_check`, sql`${notBlank(t.name)} and ${maxChars(t.name, SCHEDULE_LIMITS.listName)}`),
    ],
    // Lists follow the event's visibility exactly: the events subquery runs as the caller.
    policies: (t: Pick<ListCols, 'eventId'>) => [
      pgPolicy(`${table}_select`, { for: 'select', to: authenticatedRole, using: sql`private.is_organiser(${t.eventId}) or exists (select 1 from public.events e where e.id = ${t.eventId})` }),
      pgPolicy(`${table}_insert`, { for: 'insert', to: authenticatedRole, withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')` }),
      pgPolicy(`${table}_update`, { for: 'update', to: authenticatedRole, using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`, withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')` }),
      pgPolicy(`${table}_delete`, { for: 'delete', to: authenticatedRole, using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')` }),
    ],
  };
}

const tracksTable = listTable('tracks');
export const tracks = pgTable('tracks', { ...listColumns(), name: text('name').notNull() }, (t) => [...tracksTable.constraints(t), ...tracksTable.policies(t)]).enableRLS();

const sessionTypesTable = listTable('session_types');
export const sessionTypes = pgTable('session_types', { ...listColumns(), name: text('name').notNull() }, (t) => [...sessionTypesTable.constraints(t), ...sessionTypesTable.policies(t)]).enableRLS();

const roomsTable = listTable('rooms');
export const rooms = pgTable(
  'rooms',
  {
    ...listColumns(),
    name: text('name').notNull(),
    // The venue this room is in (same event); the foreign key is in the schedule_links migration.
    venueId: uuid('venue_id'),
  },
  (t) => [...roomsTable.constraints(t), index('rooms_event_venue_idx').on(t.eventId, t.venueId), ...roomsTable.policies(t)],
).enableRLS();

export const speakers = pgTable(
  'speakers',
  {
    ...contentColumns(),
    name: text('name').notNull(),
    jobTitle: text('job_title'),
    company: text('company'),
    bioMd: text('bio_md'),
  },
  (t) => [
    ...contentConstraints('speakers', t),
    unique('speakers_event_id_id_key').on(t.eventId, t.id),
    uniqueIndex('speakers_event_name_key').on(t.eventId, normalised(t.name)),
    check('speakers_name_check', sql`${notBlank(t.name)} and ${maxChars(t.name, SCHEDULE_LIMITS.speakerName)}`),
    check('speakers_job_title_check', sql`${t.jobTitle} is null or (${notBlank(t.jobTitle)} and ${maxChars(t.jobTitle, SCHEDULE_LIMITS.speakerTitle)})`),
    check('speakers_company_check', sql`${t.company} is null or (${notBlank(t.company)} and ${maxChars(t.company, SCHEDULE_LIMITS.speakerCompany)})`),
    check('speakers_bio_check', sql`${t.bioMd} is null or (${notBlank(t.bioMd)} and ${maxChars(t.bioMd, SCHEDULE_LIMITS.speakerBio)})`),
    ...contentPolicies('speakers', t),
  ],
).enableRLS();

// Sessions are ordered by time, not by sort_order (the column exists only because every content row has it).
export const sessions = pgTable(
  'sessions',
  {
    ...contentColumns(),
    title: text('title').notNull(),
    abstractMd: text('abstract_md'),
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    // Optional links to the event's lists; their foreign keys are in the schedule_links migration.
    roomId: uuid('room_id'),
    trackId: uuid('track_id'),
    sessionTypeId: uuid('session_type_id'),
    // The code that opens the feedback form. Generated by the database (private.new_feedback_code, created in
    // an earlier hand-written migration); readable by whoever reads the session, by design (see session_feedback).
    feedbackCode: text('feedback_code').notNull().default(sql`private.new_feedback_code()`),
  },
  (t) => [
    ...contentConstraints('sessions', t),
    unique('sessions_event_id_id_key').on(t.eventId, t.id),
    index('sessions_event_start_idx').on(t.eventId, t.startAt),
    check('sessions_title_check', sql`${notBlank(t.title)} and ${maxChars(t.title, SCHEDULE_LIMITS.sessionTitle)}`),
    check('sessions_abstract_check', sql`${t.abstractMd} is null or (${notBlank(t.abstractMd)} and ${maxChars(t.abstractMd, SCHEDULE_LIMITS.sessionAbstract)})`),
    check('sessions_time_check', sql`${t.endAt} > ${t.startAt}`),
    check('sessions_feedback_code_check', sql`${t.feedbackCode} ~ ${sql.raw(`'^[${FEEDBACK_CODE_ALPHABET}]{${FEEDBACK_CODE_LENGTH}}$'`)}`),
    ...contentPolicies('sessions', t),
  ],
).enableRLS();

// A speaker of a session, in order. Both parents must be of the same event (composite foreign keys).
// A link is readable only when the caller can read both its session and its speaker: the subqueries run as the caller.
export const sessionSpeakers = pgTable(
  'session_speakers',
  {
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    sessionId: uuid('session_id').notNull(),
    speakerId: uuid('speaker_id').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedBy: uuid('updated_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'session_speakers_pkey', columns: [t.sessionId, t.speakerId] }),
    foreignKey({ name: 'session_speakers_event_fk', columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
    foreignKey({ name: 'session_speakers_session_fk', columns: [t.eventId, t.sessionId], foreignColumns: [sessions.eventId, sessions.id] }).onDelete('cascade'),
    foreignKey({ name: 'session_speakers_speaker_fk', columns: [t.eventId, t.speakerId], foreignColumns: [speakers.eventId, speakers.id] }).onDelete('cascade'),
    index('session_speakers_event_id_idx').on(t.eventId),
    index('session_speakers_organisation_id_idx').on(t.organisationId),
    index('session_speakers_speaker_idx').on(t.eventId, t.speakerId),
    check('session_speakers_sort_order_check', sql`${t.sortOrder} >= 0`),
    pgPolicy('session_speakers_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}) or (exists (select 1 from public.sessions s where s.id = ${t.sessionId}) and exists (select 1 from public.speakers p where p.id = ${t.speakerId}))`,
    }),
    pgPolicy('session_speakers_insert', { for: 'insert', to: authenticatedRole, withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')` }),
    pgPolicy('session_speakers_update', { for: 'update', to: authenticatedRole, using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')`, withCheck: sql`private.is_organiser(${t.eventId}, 'organiser_editor')` }),
    pgPolicy('session_speakers_delete', { for: 'delete', to: authenticatedRole, using: sql`private.is_organiser(${t.eventId}, 'organiser_editor')` }),
  ],
).enableRLS();
