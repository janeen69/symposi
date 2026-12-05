import type { SupabaseClient } from '@supabase/supabase-js';
import { EVENT_STATUSES, FEEDBACK_LIMITS, type EventStatus } from '@symposi/domain';
import { fail, fromDbError, ok, type Result } from './result';

/** What the shells need of an event. Image paths are left out until a Storage bucket exists. */
export type EventSummary = {
  id: string;
  organisationId: string;
  slug: string;
  name: string;
  status: EventStatus;
  startDate: string;
  endDate: string;
  timezone: string;
  primaryColour: string | null;
  accentColour: string | null;
  /** Whole hours after a session ends during which feedback stays open. */
  feedbackWindowHours: number;
};

type DbRow = {
  id: string;
  organisation_id: string;
  slug: string;
  name: string;
  status: string;
  start_date: string;
  end_date: string;
  timezone: string;
  primary_colour: string | null;
  accent_colour: string | null;
  feedback_window_hours: number;
};

const COLUMNS = 'id, organisation_id, slug, name, status, start_date, end_date, timezone, primary_colour, accent_colour, feedback_window_hours';

const toSummary = (r: DbRow): EventSummary => ({
  id: r.id,
  organisationId: r.organisation_id,
  slug: r.slug,
  name: r.name,
  status: r.status as EventStatus,
  startDate: r.start_date,
  endDate: r.end_date,
  timezone: r.timezone,
  primaryColour: r.primary_colour,
  accentColour: r.accent_colour,
  feedbackWindowHours: r.feedback_window_hours,
});

/** One of the caller's own memberships. Display hints only: access is decided by the database. */
export type MyMembership = { eventId: string; roles: string[] };

/**
 * The events the signed-in person can read, through supabase-js, so RLS decides everything:
 * organisers see their events at any status (at AAL2), members see published and live events,
 * everyone else gets no rows. An unknown slug and an unreadable one are indistinguishable, on
 * purpose. Never throws.
 *
 * Listing by status is a display choice (an organiser who is also an attendee still sees their
 * drafts), not authorisation.
 */
export class EventsRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  /** Every event the caller can read, soonest first, optionally limited to some statuses. */
  async listMine(options?: { statuses?: readonly EventStatus[] }): Promise<Result<EventSummary[]>> {
    const statuses = options?.statuses?.filter((s) => EVENT_STATUSES.includes(s));
    try {
      let query = this.supabase.from('events').select(COLUMNS);
      if (statuses) query = query.in('status', statuses);
      const { data, error } = await query.order('start_date', { ascending: true }).order('name', { ascending: true });
      if (error) return fromDbError(error, 'shell.error.not_allowed', 'shell.error.generic');
      return ok((data as DbRow[]).map(toSummary));
    } catch {
      return fail('shell.error.generic');
    }
  }

  /**
   * Events the caller can read with this slug. A slug is unique only within one organisation, so
   * the list can hold two events; the caller then asks the person to choose. Empty means unknown
   * or unreadable.
   */
  async findBySlug(slug: string, options?: { statuses?: readonly EventStatus[] }): Promise<Result<EventSummary[]>> {
    const statuses = options?.statuses?.filter((s) => EVENT_STATUSES.includes(s));
    try {
      let query = this.supabase.from('events').select(COLUMNS).eq('slug', slug);
      if (statuses) query = query.in('status', statuses);
      const { data, error } = await query.order('name', { ascending: true });
      if (error) return fromDbError(error, 'shell.error.not_allowed', 'shell.error.generic');
      return ok((data as DbRow[]).map(toSummary));
    } catch {
      return fail('shell.error.generic');
    }
  }

  /**
   * Sets how many whole hours after a session ends its feedback stays open (organiser owners and editors). RLS decides:
   * an update that matches no row is "not allowed" (a viewer, an attendee, another organisation). Bad input makes no request.
   */
  async setFeedbackWindow(eventId: string, hours: number): Promise<Result<{ feedbackWindowHours: number }>> {
    if (!eventId) return fail('content.error.empty');
    if (!Number.isInteger(hours) || hours < FEEDBACK_LIMITS.windowMinHours || hours > FEEDBACK_LIMITS.windowMaxHours) return fail('feedback.manage.window_invalid');
    try {
      const { data, error } = await this.supabase.from('events').update({ feedback_window_hours: hours }).eq('id', eventId).select('feedback_window_hours');
      if (error) return fromDbError(error, 'shell.error.not_allowed', 'shell.error.generic');
      const row = (data as { feedback_window_hours: number }[] | null)?.[0];
      return row ? ok({ feedbackWindowHours: row.feedback_window_hours }) : fail('shell.error.not_allowed');
    } catch {
      return fail('shell.error.generic');
    }
  }

  /**
   * The caller's own memberships, used to choose what to show. Organisers can read every membership
   * of their events (to manage them), so this filters by the signed-in user instead of relying on
   * RLS alone. The user comes from the stored session: no network call.
   */
  async listMyMemberships(): Promise<Result<MyMembership[]>> {
    try {
      const { data: session } = await this.supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) return ok([]);
      const { data, error } = await this.supabase.from('event_memberships').select('event_id, roles').eq('user_id', userId);
      if (error) return fromDbError(error, 'shell.error.not_allowed', 'shell.error.generic');
      return ok((data as { event_id: string; roles: string[] }[]).map((r) => ({ eventId: r.event_id, roles: r.roles })));
    } catch {
      return fail('shell.error.generic');
    }
  }
}
