// A person's feedback on a session: a rating and an optional comment. One row per person and session
// (the natural key), so submitting is an idempotent upsert and a write replayed from the offline outbox
// is harmless. The author reads and changes their own row; organisers (AAL2) read every row of their
// event, with the author. Nobody else reads any, and there is no delete policy (rows go by cascade).
//
// The session code and the closing time are device-side conveniences (see the add-session-feedback design):
// the database checks identity, membership, a published session and "not before the session starts".
// It does not check the closing time, because a write queued offline can legitimately arrive late.
// `created_at` is set by a trigger (hand-written migration), so a client cannot choose it.
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgPolicy, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';
import { FEEDBACK_LIMITS } from '@symposi/domain';
import { maxChars, notBlank } from './content-policies';
import { events } from './events';
import { sessions } from './schedule';

export const sessionFeedback = pgTable(
  'session_feedback',
  {
    organisationId: uuid('organisation_id').notNull(),
    eventId: uuid('event_id').notNull(),
    userId: uuid('user_id').notNull().default(sql`auth.uid()`).references(() => authUsers.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').notNull(),
    rating: smallint('rating').notNull(),
    comment: text('comment'),
    // The device's clock when the person submitted: untrusted, kept so odd entries can be spotted later.
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    // Server times, set by the trigger.
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => {
    // Both the organiser and the author branches run as the caller; the session subquery is under the caller's RLS.
    const own = sql`${t.userId} = (select auth.uid())`;
    const canSubmit = sql`${own}
      and private.is_event_member(${t.eventId})
      and exists (
        select 1 from public.sessions s
        where s.id = ${t.sessionId} and s.event_id = ${t.eventId} and s.is_published and now() >= s.start_at
      )`;
    return [
      primaryKey({ name: 'session_feedback_pkey', columns: [t.userId, t.sessionId] }),
      foreignKey({ name: 'session_feedback_event_fk', columns: [t.organisationId, t.eventId], foreignColumns: [events.organisationId, events.id] }).onDelete('cascade'),
      // The session must belong to the same event as the feedback.
      foreignKey({ name: 'session_feedback_session_fk', columns: [t.eventId, t.sessionId], foreignColumns: [sessions.eventId, sessions.id] }).onDelete('cascade'),
      index('session_feedback_event_session_idx').on(t.eventId, t.sessionId),
      index('session_feedback_organisation_id_idx').on(t.organisationId),
      check('session_feedback_rating_check', sql`${t.rating} between ${sql.raw(String(FEEDBACK_LIMITS.ratingMin))} and ${sql.raw(String(FEEDBACK_LIMITS.ratingMax))}`),
      check('session_feedback_comment_check', sql`${t.comment} is null or (${notBlank(t.comment)} and ${maxChars(t.comment, FEEDBACK_LIMITS.comment)})`),
      pgPolicy('session_feedback_select', {
        for: 'select',
        to: authenticatedRole,
        using: sql`${own} or private.is_organiser(${t.eventId})`,
      }),
      pgPolicy('session_feedback_insert', { for: 'insert', to: authenticatedRole, withCheck: canSubmit }),
      pgPolicy('session_feedback_update', { for: 'update', to: authenticatedRole, using: own, withCheck: canSubmit }),
    ];
  },
).enableRLS();
