import type { SupabaseClient } from '@supabase/supabase-js';
import { validateFeedback } from '@symposi/domain';
import { fail, ok, type Result } from './result';

/**
 * One person's feedback on one session. `id` is the session id (a person has at most one row per session),
 * which is what the offline cache keys its rows by. `submittedAt` is the device's clock (untrusted);
 * `createdAt` and `updatedAt` are the server's.
 */
export type SessionFeedback = {
  id: string; organisationId: string; eventId: string; sessionId: string;
  rating: number; comment: string | null; submittedAt: string; createdAt: string; updatedAt: string;
};

/** What a person sends: the scope, the session, the rating and the optional comment, and when the device says it was submitted. */
export type FeedbackInput = { organisationId: string; eventId: string; sessionId: string; rating: number; comment?: string | null; submittedAt?: string };

/** An organiser's view of one entry: the row plus who wrote it (null when the name cannot be read). */
export type FeedbackEntry = SessionFeedback & { userId: string; authorName: string | null };

/** The count and average rating of one session (organisers only; an attendee's own row at most). */
export type FeedbackSummary = { sessionId: string; count: number; average: number };

type DbError = { code?: string; message?: string } | null | undefined;
type DbRow = Record<string, unknown>;

const COLUMNS = 'organisation_id, event_id, session_id, rating, comment, submitted_at, created_at, updated_at';
const iso = (v: unknown) => new Date(v as string).toISOString();

/** 42501 is what RLS and the guard trigger raise (not a member, draft or not started, not yours); a foreign key failure means the session is gone. Raw text never reaches callers. */
function mapWriteError(error: DbError): Result<never> {
  if (error?.code === '42501' || error?.code === '23503') return fail('feedback.error.not_sent');
  return fail('content.error.generic');
}

function mapReadError(error: DbError): Result<never> {
  return fail(error?.code === '42501' ? 'content.error.not_allowed' : 'content.error.generic');
}

const toFeedback = (r: DbRow): SessionFeedback => ({
  id: r.session_id as string,
  organisationId: r.organisation_id as string,
  eventId: r.event_id as string,
  sessionId: r.session_id as string,
  rating: Number(r.rating),
  comment: (r.comment as string | null) ?? null,
  submittedAt: iso(r.submitted_at),
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

/**
 * Session feedback through supabase-js, so RLS decides: a person reads and writes only their own rows, and
 * organisers (AAL2) read every row of their event. The submit is an upsert on the natural key, so the offline
 * outbox can send it twice. The session code and the closing time are checked on the device, not here. Never throws.
 */
export class FeedbackRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  /**
   * The caller's own feedback in one event. Always filtered by the caller's id, because an organiser who is also an
   * attendee can read everyone's rows and the attendee app must hold only their own.
   */
  async listOwn(eventId: string): Promise<Result<SessionFeedback[]>> {
    try {
      const { data: auth } = await this.supabase.auth.getSession();
      const userId = auth.session?.user.id;
      if (!userId) return fail('content.error.not_allowed');
      const { data, error } = await this.supabase
        .from('session_feedback').select(COLUMNS).eq('event_id', eventId).eq('user_id', userId)
        .order('created_at').order('session_id');
      if (error) return mapReadError(error);
      return ok(((data ?? []) as DbRow[]).map(toFeedback));
    } catch {
      return fail('content.error.generic');
    }
  }

  /** Sends one person's feedback for a session, replacing an earlier row. Sending it twice is harmless. Returns the stored row, with the server's times. */
  async submit(input: FeedbackInput): Promise<Result<SessionFeedback>> {
    if (!input.sessionId || !input.eventId || !input.organisationId) return fail('content.error.empty');
    const problem = validateFeedback({ rating: input.rating, comment: input.comment });
    if (!problem.ok) {
      if (problem.field === 'rating') return fail('feedback.error.rating_required');
      return fail(problem.reason === 'too_long' ? 'feedback.error.comment_too_long' : 'content.error.empty');
    }
    try {
      const row: DbRow = {
        organisation_id: input.organisationId,
        event_id: input.eventId,
        session_id: input.sessionId,
        rating: input.rating,
        comment: input.comment ?? null,
      };
      if (input.submittedAt) row['submitted_at'] = input.submittedAt;
      const { data, error } = await this.supabase
        .from('session_feedback').upsert(row, { onConflict: 'user_id,session_id' }).select(COLUMNS).single();
      if (error) return mapWriteError(error);
      return ok(toFeedback(data as DbRow));
    } catch {
      return fail('content.error.generic');
    }
  }

  /** The count and average rating of each session of an event that has feedback (organisers; anyone else sees at most their own). */
  async summary(eventId: string): Promise<Result<FeedbackSummary[]>> {
    try {
      const { data, error } = await this.supabase
        .from('session_feedback_summary').select('session_id, feedback_count, average_rating').eq('event_id', eventId);
      if (error) return mapReadError(error);
      return ok(((data ?? []) as DbRow[]).map((r) => ({ sessionId: r['session_id'] as string, count: Number(r['feedback_count']), average: Number(r['average_rating']) })));
    } catch {
      return fail('content.error.generic');
    }
  }

  /**
   * Every entry for one session, newest first, each with the author's display name. The name is a second read of
   * profiles (there is no foreign key to embed); a name that cannot be read becomes null, never an error.
   */
  async listForSession(eventId: string, sessionId: string): Promise<Result<FeedbackEntry[]>> {
    try {
      const { data, error } = await this.supabase
        .from('session_feedback').select(`user_id, ${COLUMNS}`).eq('event_id', eventId).eq('session_id', sessionId)
        .order('created_at', { ascending: false }).order('user_id');
      if (error) return mapReadError(error);
      const rows = (data ?? []) as DbRow[];
      const names = new Map<string, string | null>();
      const ids = [...new Set(rows.map((r) => r['user_id'] as string))];
      if (ids.length > 0) {
        try {
          const { data: profiles } = await this.supabase.from('profiles').select('user_id, display_name').in('user_id', ids);
          for (const p of (profiles ?? []) as DbRow[]) names.set(p['user_id'] as string, ((p['display_name'] as string | null) ?? '').trim() || null);
        } catch {
          // names stay null
        }
      }
      return ok(rows.map((r) => ({ ...toFeedback(r), userId: r['user_id'] as string, authorName: names.get(r['user_id'] as string) ?? null })));
    } catch {
      return fail('content.error.generic');
    }
  }

  /** Replaces a session's feedback code with a newly generated one (organiser editors and owners) and returns it. */
  async regenerateCode(sessionId: string): Promise<Result<{ feedbackCode: string }>> {
    if (!sessionId) return fail('content.error.empty');
    try {
      const { data, error } = await this.supabase.rpc('regenerate_feedback_code', { p_session_id: sessionId });
      if (error) return error.code === '42501' ? fail('content.error.not_allowed') : fail('content.error.generic');
      return typeof data === 'string' ? ok({ feedbackCode: data }) : fail('content.error.generic');
    } catch {
      return fail('content.error.generic');
    }
  }
}
