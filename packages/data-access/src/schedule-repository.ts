import type { SupabaseClient } from '@supabase/supabase-js';
import { type LabelKey, type ScheduleKind, validateScheduleFields } from '@symposi/domain';
import type { CreateOptions, Scope } from './content-repository';
import { fail, ok, type Result } from './result';

// ----------------------------------------------------------------------------- row types

type ListBase = { id: string; organisationId: string; eventId: string; sortOrder: number; createdAt: string; updatedAt: string };
type Published = ListBase & { isPublished: boolean };
export type Track = ListBase & { name: string };
export type SessionType = ListBase & { name: string };
export type Room = ListBase & { name: string; venueId: string | null };
export type Speaker = Published & { name: string; jobTitle: string | null; company: string | null; bioMd: string | null };
/** `startAt` and `endAt` are ISO instants (UTC); the apps show them in the event's time zone. */
export type Session = Published & {
  title: string; abstractMd: string | null; startAt: string; endAt: string;
  roomId: string | null; trackId: string | null; sessionTypeId: string | null;
};
export type SessionSpeaker = { eventId: string; sessionId: string; speakerId: string; sortOrder: number };

/** One event's whole schedule: the set an offline client caches and replaces wholesale. */
export type Schedule = {
  tracks: Track[]; rooms: Room[]; sessionTypes: SessionType[]; speakers: Speaker[]; sessions: Session[]; sessionSpeakers: SessionSpeaker[];
};

// ---------------------------------------------------------------- per-kind configuration

type Config = { table: string; fields: Record<string, string>; columns: string; published: boolean; order: string[] };
const LIST_COLUMNS = 'id, organisation_id, event_id, sort_order, created_at, updated_at';
const PUB_COLUMNS = `${LIST_COLUMNS}, is_published`;
const READING_ORDER = ['sort_order', 'created_at', 'id'];

const CONFIG: Record<ScheduleKind, Config> = {
  track: { table: 'tracks', fields: { name: 'name' }, columns: `${LIST_COLUMNS}, name`, published: false, order: READING_ORDER },
  session_type: { table: 'session_types', fields: { name: 'name' }, columns: `${LIST_COLUMNS}, name`, published: false, order: READING_ORDER },
  room: { table: 'rooms', fields: { name: 'name', venueId: 'venue_id' }, columns: `${LIST_COLUMNS}, name, venue_id`, published: false, order: READING_ORDER },
  speaker: {
    table: 'speakers',
    fields: { name: 'name', jobTitle: 'job_title', company: 'company', bioMd: 'bio_md' },
    columns: `${PUB_COLUMNS}, name, job_title, company, bio_md`,
    published: true,
    order: READING_ORDER,
  },
  session: {
    table: 'sessions',
    fields: { title: 'title', abstractMd: 'abstract_md', startAt: 'start_at', endAt: 'end_at', roomId: 'room_id', trackId: 'track_id', sessionTypeId: 'session_type_id' },
    columns: `${PUB_COLUMNS}, title, abstract_md, start_at, end_at, room_id, track_id, session_type_id`,
    published: true,
    // A session is placed by its time, not by sort_order.
    order: ['start_at', 'end_at', 'title', 'id'],
  },
};

type DbRow = Record<string, unknown>;

function toRow<T>(kind: ScheduleKind, r: DbRow): T {
  const cfg = CONFIG[kind];
  const out: Record<string, unknown> = { id: r.id, organisationId: r.organisation_id, eventId: r.event_id, sortOrder: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at };
  if (cfg.published) out.isPublished = r.is_published;
  for (const [camel, snake] of Object.entries(cfg.fields)) out[camel] = r[snake] ?? null;
  // PostgREST writes timestamptz as `...+00:00`; one canonical form (`...Z`) keeps cached and compared values identical.
  if (kind === 'session') for (const key of ['startAt', 'endAt']) out[key] = new Date(out[key] as string).toISOString();
  return out as T;
}

/** Only the kind's own fields, snake_cased: nothing else the caller passes (and never updated_by) is ever sent. */
function toPayload(kind: ScheduleKind, fields: Record<string, unknown>): DbRow {
  const out: DbRow = {};
  for (const [camel, snake] of Object.entries(CONFIG[kind].fields)) if (fields[camel] !== undefined) out[snake] = fields[camel];
  return out;
}

type DbError = { code?: string; message?: string } | null | undefined;
/**
 * 42501 is what RLS and the guard triggers raise; 23505 a duplicate name; a check violation of the
 * time constraint is a bad time range. Raw database text never reaches the caller.
 */
function mapError(error: DbError): Result<never> {
  if (error?.code === '42501') return fail('content.error.not_allowed');
  if (error?.code === '23505') return fail('content.error.duplicate');
  if (error?.code === '23514' && error.message?.includes('sessions_time_check')) return fail('content.error.bad_time');
  return fail('content.error.generic');
}

const invalid = (reason: string): Result<never> => fail(`content.error.${reason}` as LabelKey);

/**
 * The event schedule through supabase-js, so RLS decides everything: organiser editors and owners
 * (AAL2) write, event members read what is published (lists are always readable), others get
 * nothing. Never throws. Same conventions as `ContentRepository`: label-key errors, an update that
 * matches nothing is "not allowed", a delete that matches nothing re-reads the row.
 */
export class ScheduleRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  // ------------------------------------------------------------------------------ reading

  /** Everything the caller may see of one event's schedule: six reads in parallel, one set (a failed read fails the whole). */
  async listSchedule(eventId: string): Promise<Result<Schedule>> {
    const [tracks, rooms, types, speakers, sessions, links] = await Promise.all([
      this.listTracks(eventId), this.listRooms(eventId), this.listSessionTypes(eventId),
      this.listSpeakers(eventId), this.listSessions(eventId), this.listSessionSpeakers(eventId),
    ]);
    if (!tracks.ok) return tracks;
    if (!rooms.ok) return rooms;
    if (!types.ok) return types;
    if (!speakers.ok) return speakers;
    if (!sessions.ok) return sessions;
    if (!links.ok) return links;
    return ok({ tracks: tracks.value, rooms: rooms.value, sessionTypes: types.value, speakers: speakers.value, sessions: sessions.value, sessionSpeakers: links.value });
  }

  // One read per table: each cached table in the attendee app has its own fetcher.
  listTracks(eventId: string) { return this.list<Track>('track', eventId); }
  listRooms(eventId: string) { return this.list<Room>('room', eventId); }
  listSessionTypes(eventId: string) { return this.list<SessionType>('session_type', eventId); }
  listSpeakers(eventId: string) { return this.list<Speaker>('speaker', eventId); }
  listSessions(eventId: string) { return this.list<Session>('session', eventId); }

  async listSessionSpeakers(eventId: string): Promise<Result<SessionSpeaker[]>> {
    try {
      const { data, error } = await this.supabase
        .from('session_speakers').select('event_id, session_id, speaker_id, sort_order').eq('event_id', eventId)
        .order('session_id').order('sort_order').order('speaker_id');
      if (error) return mapError(error);
      return ok(((data ?? []) as DbRow[]).map((r) => ({ eventId: r.event_id as string, sessionId: r.session_id as string, speakerId: r.speaker_id as string, sortOrder: r.sort_order as number })));
    } catch {
      return fail('content.error.generic');
    }
  }

  // ------------------------------------------------------------------------------ lists

  createTrack(scope: Scope, input: { name: string }, options?: CreateOptions) { return this.create<Track>('track', scope, input, options); }
  updateTrack(id: string, patch: { name?: string }) { return this.update<Track>('track', id, patch); }
  deleteTrack(id: string) { return this.remove('track', id); }

  createSessionType(scope: Scope, input: { name: string }, options?: CreateOptions) { return this.create<SessionType>('session_type', scope, input, options); }
  updateSessionType(id: string, patch: { name?: string }) { return this.update<SessionType>('session_type', id, patch); }
  deleteSessionType(id: string) { return this.remove('session_type', id); }

  /** `venueId` places the room in a venue of the same event (the database rejects another event's venue). */
  createRoom(scope: Scope, input: { name: string; venueId?: string | null }, options?: CreateOptions) { return this.create<Room>('room', scope, input, options); }
  updateRoom(id: string, patch: { name?: string; venueId?: string | null }) { return this.update<Room>('room', id, patch); }
  deleteRoom(id: string) { return this.remove('room', id); }

  // ---------------------------------------------------------------------------- speakers

  createSpeaker(scope: Scope, input: { name: string; jobTitle?: string | null; company?: string | null; bioMd?: string | null }, options?: CreateOptions) { return this.create<Speaker>('speaker', scope, input, options); }
  updateSpeaker(id: string, patch: { name?: string; jobTitle?: string | null; company?: string | null; bioMd?: string | null }) { return this.update<Speaker>('speaker', id, patch); }
  deleteSpeaker(id: string) { return this.remove('speaker', id); }

  // ---------------------------------------------------------------------------- sessions

  /** Times are ISO instants (UTC). Room, track and type are optional ids of the same event. */
  createSession(
    scope: Scope,
    input: { title: string; startAt: string; endAt: string; abstractMd?: string | null; roomId?: string | null; trackId?: string | null; sessionTypeId?: string | null },
    options?: CreateOptions,
  ) { return this.create<Session>('session', scope, input, options); }
  updateSession(
    id: string,
    patch: { title?: string; startAt?: string; endAt?: string; abstractMd?: string | null; roomId?: string | null; trackId?: string | null; sessionTypeId?: string | null },
  ) { return this.update<Session>('session', id, patch); }
  deleteSession(id: string) { return this.remove('session', id); }

  /**
   * Replaces a session's speakers with `speakerIds`, in that order, in one transaction (the
   * `set_session_speakers` function, which runs under the caller's RLS). Nothing changes if it fails.
   */
  async setSessionSpeakers(sessionId: string, speakerIds: string[]): Promise<Result<{ count: number }>> {
    if (new Set(speakerIds).size !== speakerIds.length) return fail('content.error.duplicate');
    try {
      const { data, error } = await this.supabase.rpc('set_session_speakers', { p_session_id: sessionId, p_speaker_ids: speakerIds });
      if (error) return mapError(error);
      return ok({ count: typeof data === 'number' ? data : speakerIds.length });
    } catch {
      return fail('content.error.generic');
    }
  }

  // ------------------------------------------------------------------ publishing, order

  /** Publish or unpublish a speaker or a session. Attendees stop seeing an unpublished row at once. */
  async setPublished(kind: 'speaker' | 'session', id: string, isPublished: boolean): Promise<Result<{ id: string; isPublished: boolean }>> {
    const res = await this.patch(kind, id, { is_published: isPublished });
    return res.ok ? ok({ id, isPublished }) : res;
  }

  /**
   * Gives the rows `sort_order` 0..n-1 in the order of `ids`, one update per row in sequence. NOT atomic:
   * an interrupted call leaves a valid but mixed order that can simply be redone. Stops at the first failure.
   * Sessions are ordered by their time and cannot be reordered.
   */
  async reorder(kind: Exclude<ScheduleKind, 'session'>, eventId: string, ids: string[]): Promise<Result<{ updated: number }>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0 || unique.length !== ids.length) return invalid('empty');
    try {
      for (const [position, id] of unique.entries()) {
        const { data, error } = await this.supabase.from(CONFIG[kind].table).update({ sort_order: position }).eq('id', id).eq('event_id', eventId).select('id');
        if (error) return mapError(error);
        if (!data || data.length === 0) return fail('content.error.not_allowed');
      }
      return ok({ updated: unique.length });
    } catch {
      return fail('content.error.generic');
    }
  }

  // ------------------------------------------------------------------------- internals

  private async list<T>(kind: ScheduleKind, eventId: string): Promise<Result<T[]>> {
    try {
      let query = this.supabase.from(CONFIG[kind].table).select(CONFIG[kind].columns).eq('event_id', eventId);
      for (const column of CONFIG[kind].order) query = query.order(column);
      const { data, error } = await query;
      if (error) return mapError(error);
      return ok(((data ?? []) as unknown as DbRow[]).map((r) => toRow<T>(kind, r)));
    } catch {
      return fail('content.error.generic');
    }
  }

  private async create<T>(kind: ScheduleKind, scope: Scope, input: Record<string, unknown>, options: CreateOptions = {}): Promise<Result<T>> {
    const check = validateScheduleFields(kind, input);
    if (!check.ok) return invalid(check.reason);
    const payload: DbRow = { organisation_id: scope.organisationId, event_id: scope.eventId, ...toPayload(kind, input) };
    if (options.sortOrder !== undefined) payload.sort_order = options.sortOrder;
    if (options.isPublished !== undefined && CONFIG[kind].published) payload.is_published = options.isPublished;
    try {
      const { data, error } = await this.supabase.from(CONFIG[kind].table).insert(payload).select(CONFIG[kind].columns);
      if (error) return mapError(error);
      const row = (data as unknown as DbRow[] | null)?.[0];
      return row ? ok(toRow<T>(kind, row)) : fail('content.error.not_allowed');
    } catch {
      return fail('content.error.generic');
    }
  }

  private async update<T>(kind: ScheduleKind, id: string, patch: Record<string, unknown>): Promise<Result<T>> {
    const check = validateScheduleFields(kind, patch, { partial: true });
    if (!check.ok) return invalid(check.reason);
    const payload = toPayload(kind, patch);
    if (Object.keys(payload).length === 0) return invalid('empty');
    const res = await this.patch(kind, id, payload);
    return res.ok ? ok(toRow<T>(kind, res.value)) : res;
  }

  /** Update by id and return the stored row. Zero rows means the row is missing or hidden from this caller. */
  private async patch(kind: ScheduleKind, id: string, payload: DbRow): Promise<Result<DbRow>> {
    try {
      const { data, error } = await this.supabase.from(CONFIG[kind].table).update(payload).eq('id', id).select(CONFIG[kind].columns);
      if (error) return mapError(error);
      const row = (data as unknown as DbRow[] | null)?.[0];
      return row ? ok(row) : fail('content.error.not_allowed');
    } catch {
      return fail('content.error.generic');
    }
  }

  private async remove(kind: ScheduleKind, id: string): Promise<Result<{ removed: boolean }>> {
    try {
      const { data, error } = await this.supabase.from(CONFIG[kind].table).delete().eq('id', id).select('id');
      if (error) return mapError(error);
      if (data && data.length > 0) return ok({ removed: true });
      const still = await this.supabase.from(CONFIG[kind].table).select('id').eq('id', id);
      if (still.error) return mapError(still.error);
      return still.data && still.data.length > 0 ? fail('content.error.not_allowed') : ok({ removed: false });
    } catch {
      return fail('content.error.generic');
    }
  }
}
