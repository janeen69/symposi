import { sql } from 'drizzle-orm';
import {
  check,
  date,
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
import { FEEDBACK_LIMITS } from '@symposi/domain';
import { EVENT_STATUSES, sqlList } from './enums';
import { organisations } from './organisations';

// One edition of an event. Created and deleted only by privileged processes.
// Status changes are owner-only (enforced by a trigger, see the guard migration).
export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('draft'),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    timezone: text('timezone').notNull(),
    logoPath: text('logo_path'),
    bannerPath: text('banner_path'),
    primaryColour: text('primary_colour'),
    accentColour: text('accent_colour'),
    // Whole hours after a session ends during which feedback stays open (the device checks it; see session_feedback).
    feedbackWindowHours: integer('feedback_window_hours').notNull().default(FEEDBACK_LIMITS.windowDefaultHours),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Target for composite foreign keys from every event-owned table.
    unique('events_organisation_id_id_key').on(t.organisationId, t.id),
    unique('events_organisation_id_slug_key').on(t.organisationId, t.slug),
    index('events_organisation_id_idx').on(t.organisationId),
    check('events_status_check', sql`${t.status} in (${sql.raw(sqlList(EVENT_STATUSES))})`),
    check('events_dates_check', sql`${t.endDate} >= ${t.startDate}`),
    check('events_feedback_window_check', sql`${t.feedbackWindowHours} between ${sql.raw(String(FEEDBACK_LIMITS.windowMinHours))} and ${sql.raw(String(FEEDBACK_LIMITS.windowMaxHours))}`),
    check('events_timezone_check', sql`private.is_valid_timezone(${t.timezone})`),
    check('events_primary_colour_check', sql`${t.primaryColour} ~ '^#[0-9a-fA-F]{6}$'`),
    check('events_accent_colour_check', sql`${t.accentColour} ~ '^#[0-9a-fA-F]{6}$'`),
    // Storage object paths only: no scheme, spaces or inline data. (Postgres caps regex
    // repetition at 255, so the length limit is a separate condition.)
    check('events_logo_path_check', sql`${t.logoPath} ~ '^[A-Za-z0-9_./-]+$' and char_length(${t.logoPath}) <= 500`),
    check('events_banner_path_check', sql`${t.bannerPath} ~ '^[A-Za-z0-9_./-]+$' and char_length(${t.bannerPath}) <= 500`),

    pgPolicy('events_select_organisers', {
      for: 'select',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.id})`,
    }),
    pgPolicy('events_select_participants', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.status} in ('published', 'live') and private.is_event_member(${t.id})`,
    }),
    pgPolicy('events_update_organisers', {
      for: 'update',
      to: authenticatedRole,
      using: sql`private.is_organiser(${t.id}, 'organiser_editor')`,
      withCheck: sql`private.is_organiser(${t.id}, 'organiser_editor')`,
    }),
  ],
).enableRLS();
