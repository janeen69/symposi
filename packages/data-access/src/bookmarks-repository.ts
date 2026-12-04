import type { SupabaseClient } from '@supabase/supabase-js';
import { fail, ok, type Result } from './result';

/**
 * One person's bookmark. `id` is the session id (a person has at most one bookmark per session), which is
 * what the offline cache keys its rows by.
 */
export type Bookmark = { id: string; organisationId: string; eventId: string; sessionId: string; createdAt: string };

type DbError = { code?: string; message?: string } | null | undefined;
type DbRow = Record<string, unknown>;

/** 42501 is what RLS raises (not your session, not visible, not yours); a foreign key failure means the session is gone. Raw text never reaches callers. */
function mapError(error: DbError): Result<never> {
  if (error?.code === '42501' || error?.code === '23503') return fail('content.error.not_allowed');
  return fail('content.error.generic');
}

const toBookmark = (r: DbRow): Bookmark => ({
  id: r.session_id as string,
  organisationId: r.organisation_id as string,
  eventId: r.event_id as string,
  sessionId: r.session_id as string,
  createdAt: new Date(r.created_at as string).toISOString(),
});

/**
 * A person's own bookmarks through supabase-js, so RLS decides: only the caller's rows are ever visible or
 * writable, and only sessions the caller can read can be bookmarked. Both writes are idempotent, which is what
 * lets the offline outbox replay them. Never throws.
 */
export class BookmarksRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  /** The caller's bookmarks in one event, oldest first. */
  async list(eventId: string): Promise<Result<Bookmark[]>> {
    try {
      const { data, error } = await this.supabase
        .from('bookmarks').select('organisation_id, event_id, session_id, created_at').eq('event_id', eventId)
        .order('created_at').order('session_id');
      if (error) return mapError(error);
      return ok(((data ?? []) as DbRow[]).map(toBookmark));
    } catch {
      return fail('content.error.generic');
    }
  }

  /** Bookmarks a session. Adding one that exists is success and changes nothing. */
  async add(scope: { organisationId: string; eventId: string }, sessionId: string): Promise<Result<{ sessionId: string }>> {
    if (!sessionId) return fail('content.error.empty');
    try {
      const { error } = await this.supabase
        .from('bookmarks')
        .upsert({ organisation_id: scope.organisationId, event_id: scope.eventId, session_id: sessionId }, { onConflict: 'user_id,session_id', ignoreDuplicates: true });
      if (error) return mapError(error);
      return ok({ sessionId });
    } catch {
      return fail('content.error.generic');
    }
  }

  /** Removes a bookmark. Removing one that does not exist is success. */
  async remove(sessionId: string): Promise<Result<{ sessionId: string }>> {
    if (!sessionId) return fail('content.error.empty');
    try {
      const { error } = await this.supabase.from('bookmarks').delete().eq('session_id', sessionId);
      if (error) return mapError(error);
      return ok({ sessionId });
    } catch {
      return fail('content.error.generic');
    }
  }
}
