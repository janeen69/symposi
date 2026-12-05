// Polls an organiser asks of an event: single choice, one vote per person, four states (draft, published, ended,
// archived) an editor can move between freely. Three tables:
//   polls         the question, its state, start and end, and two settings (can a vote change, who sees results)
//   poll_options  the ordered answers; the set is frozen once the poll has been published (trigger)
//   poll_votes    one row per person and poll; only its author reads it, organisers included
// Attendees read published and ended polls of their own event; organisers read every poll; editors write.
//
// Not declared here, because Drizzle cannot express them: the foreign key from polls to sessions uses
// ON DELETE SET NULL (session_id), and the triggers and functions (voting, totals) are hand-written.
// All of them are in the `polls_rules` migration.
import { sql } from 'drizzle-orm';
import { type AnyPgColumn, boolean, check, foreignKey, index, integer, pgPolicy, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { POLL_ATTENDEE_STATUSES, POLL_LIMITS, POLL_RESULTS_VISIBILITIES, POLL_STATUSES } from '@symposi/domain';
import { maxChars, notBlank } from './content-policies';
import { sqlList } from './enums';
import { events } from './events';

const editor = (eventId: AnyPgColumn) => sql`private.is_organiser(${eventId}, 'organiser_editor')`;
const attendeeVisible = sql.raw(`status in (${sqlList(POLL_ATTENDEE_STATUSES)})`);

export const polls = pgTable(
  'polls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    // The session this poll belongs to, if any (same event; the foreign key is in the polls_rules migration).
    sessionId: uuid('session_id'),
    question: text('question').notNull(),
    status: text('status').notNull().default('draft'),
    // Open from startAt, or from the first publish when it is not set. Closed at endAt, or when the poll is ended.
    startAt: timestamp('start_at', { withTimezone: true }),
    endAt: timestamp('end_at', { withTimezone: true }),
    // When the poll was first published (a trigger sets it once); the answers are frozen from then on.
    publishedAt: timestamp('published_at', { withTimezone: true }),
    allowVoteChange: boolean('allow_vote_change').notNull().default(false),
    resultsVisibility: text('results_visibility').notNull().default('never'),
    updatedBy: uuid('updated_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'polls_event_fk', columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
    unique('polls_event_id_id_key').on(t.eventId, t.id),
    index('polls_event_id_idx').on(t.eventId),
    index('polls_organisation_id_idx').on(t.organisationId),
    index('polls_event_session_idx').on(t.eventId, t.sessionId),
    check('polls_question_check', sql`${notBlank(t.question)} and ${maxChars(t.question, POLL_LIMITS.question)}`),
    check('polls_status_check', sql`${t.status} in (${sql.raw(sqlList(POLL_STATUSES))})`),
    check('polls_results_visibility_check', sql`${t.resultsVisibility} in (${sql.raw(sqlList(POLL_RESULTS_VISIBILITIES))})`),
    check('polls_time_check', sql`${t.startAt} is null or ${t.endAt} is null or ${t.endAt} > ${t.startAt}`),
    // Organisers read every poll; a member reads published and ended ones (the events subquery is not needed:
    // is_event_member already ties the caller to the event).
    pgPolicy('polls_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}) or (private.is_event_member(${t.eventId}) and ${t.status} in (${sql.raw(sqlList(POLL_ATTENDEE_STATUSES))}))`,
    }),
    pgPolicy('polls_insert', { for: 'insert', to: authenticatedRole, withCheck: editor(t.eventId) }),
    pgPolicy('polls_update', { for: 'update', to: authenticatedRole, using: editor(t.eventId), withCheck: editor(t.eventId) }),
    pgPolicy('polls_delete', { for: 'delete', to: authenticatedRole, using: editor(t.eventId) }),
  ],
).enableRLS();

export const pollOptions = pgTable(
  'poll_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    pollId: uuid('poll_id').notNull(),
    label: text('label').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedBy: uuid('updated_by').references(() => authUsers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'poll_options_event_fk', columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
    // The answer belongs to a poll of the same event.
    foreignKey({ name: 'poll_options_poll_fk', columns: [t.eventId, t.pollId], foreignColumns: [polls.eventId, polls.id] }).onDelete('cascade'),
    // A vote names (poll, option), so an answer of another poll cannot be named.
    unique('poll_options_poll_id_id_key').on(t.pollId, t.id),
    index('poll_options_poll_sort_idx').on(t.pollId, t.sortOrder),
    index('poll_options_event_id_idx').on(t.eventId),
    index('poll_options_organisation_id_idx').on(t.organisationId),
    check('poll_options_label_check', sql`${notBlank(t.label)} and ${maxChars(t.label, POLL_LIMITS.option)}`),
    check('poll_options_sort_order_check', sql`${t.sortOrder} >= 0`),
    // A member reads the answers of a poll they can read (the subquery runs as the caller, so drafts and archived polls are invisible).
    pgPolicy('poll_options_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.eventId}) or (private.is_event_member(${t.eventId}) and exists (select 1 from public.polls p where p.id = ${t.pollId} and p.${attendeeVisible}))`,
    }),
    pgPolicy('poll_options_insert', { for: 'insert', to: authenticatedRole, withCheck: editor(t.eventId) }),
    pgPolicy('poll_options_update', { for: 'update', to: authenticatedRole, using: editor(t.eventId), withCheck: editor(t.eventId) }),
    pgPolicy('poll_options_delete', { for: 'delete', to: authenticatedRole, using: editor(t.eventId) }),
  ],
).enableRLS();

export const pollVotes = pgTable(
  'poll_votes',
  {
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    userId: uuid('user_id').notNull().default(sql`auth.uid()`).references(() => authUsers.id, { onDelete: 'cascade' }),
    pollId: uuid('poll_id').notNull(),
    optionId: uuid('option_id').notNull(),
    // Server times, set by a trigger; a client cannot choose them.
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => {
    const own = sql`${t.userId} = (select auth.uid())`;
    // The poll is published, has started and has not closed. The subquery runs as the caller, so a draft or archived
    // poll, or one of another event, is not visible and the vote is refused.
    const open = sql`private.is_event_member(${t.eventId}) and exists (
      select 1 from public.polls p
      where p.id = ${t.pollId} and p.event_id = ${t.eventId} and p.status = 'published'
        and coalesce(p.start_at, p.published_at) <= now() and (p.end_at is null or p.end_at > now())
    )`;
    return [
      primaryKey({ name: 'poll_votes_pkey', columns: [t.userId, t.pollId] }),
      foreignKey({ name: 'poll_votes_event_fk', columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
      foreignKey({ name: 'poll_votes_poll_fk', columns: [t.eventId, t.pollId], foreignColumns: [polls.eventId, polls.id] }).onDelete('cascade'),
      foreignKey({ name: 'poll_votes_option_fk', columns: [t.pollId, t.optionId], foreignColumns: [pollOptions.pollId, pollOptions.id] }).onDelete('cascade'),
      index('poll_votes_poll_option_idx').on(t.pollId, t.optionId),
      index('poll_votes_event_id_idx').on(t.eventId),
      index('poll_votes_organisation_id_idx').on(t.organisationId),
      // Only the author reads a vote. Organisers, speakers and everyone else read nothing.
      pgPolicy('poll_votes_select', { for: 'select', to: authenticatedRole, using: own }),
      pgPolicy('poll_votes_insert', { for: 'insert', to: authenticatedRole, withCheck: sql`${own} and ${open}` }),
      // A change needs the poll to allow it as well.
      pgPolicy('poll_votes_update', {
        for: 'update',
        to: authenticatedRole,
        using: own,
        withCheck: sql`${own} and ${open} and exists (select 1 from public.polls p where p.id = ${t.pollId} and p.allow_vote_change)`,
      }),
    ];
  },
).enableRLS();
