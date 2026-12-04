import type { SupabaseClient } from '@supabase/supabase-js';
import { type ContentKind, type LabelKey, validateContentFields } from '@symposi/domain';
import { fail, ok, type Result } from './result';

// ----------------------------------------------------------------------------- row types

type Base = { id: string; organisationId: string; eventId: string; sortOrder: number; isPublished: boolean; createdAt: string; updatedAt: string };
export type FaqGroup = Base & { title: string };
export type FaqEntry = Base & { groupId: string; question: string; answerMd: string };
export type Venue = Base & { name: string; address: string | null; notesMd: string | null };
export type InfoPage = Base & { slug: string; title: string; bodyMd: string };

/** One event's content: the whole set an offline client caches and replaces wholesale. */
export type EventContent = { faqGroups: FaqGroup[]; faqEntries: FaqEntry[]; venues: Venue[]; infoPages: InfoPage[] };
export type Scope = { organisationId: string; eventId: string };
export type CreateOptions = { sortOrder?: number; isPublished?: boolean };

// ---------------------------------------------------------------- per-kind configuration

type Config = { table: string; fields: Record<string, string>; columns: string };
const BASE_COLUMNS = 'id, organisation_id, event_id, sort_order, is_published, created_at, updated_at';

const CONFIG: Record<ContentKind, Config> = {
  faq_group: { table: 'faq_groups', fields: { title: 'title' }, columns: `${BASE_COLUMNS}, title` },
  faq_entry: {
    table: 'faq_entries',
    fields: { groupId: 'group_id', question: 'question', answerMd: 'answer_md' },
    columns: `${BASE_COLUMNS}, group_id, question, answer_md`,
  },
  venue: { table: 'venues', fields: { name: 'name', address: 'address', notesMd: 'notes_md' }, columns: `${BASE_COLUMNS}, name, address, notes_md` },
  info_page: { table: 'info_pages', fields: { slug: 'slug', title: 'title', bodyMd: 'body_md' }, columns: `${BASE_COLUMNS}, slug, title, body_md` },
};

type DbRow = Record<string, unknown>;

/** snake_case row from the database to the camelCase type, for the base columns and the kind's own fields. */
function toRow<T>(kind: ContentKind, r: DbRow): T {
  const out: Record<string, unknown> = {
    id: r.id, organisationId: r.organisation_id, eventId: r.event_id, sortOrder: r.sort_order,
    isPublished: r.is_published, createdAt: r.created_at, updatedAt: r.updated_at,
  };
  for (const [camel, snake] of Object.entries(CONFIG[kind].fields)) out[camel] = r[snake] ?? null;
  return out as T;
}

/** Only the kind's own fields, snake_cased: nothing else the caller passes (and never updated_by) is ever sent. */
function toPayload(kind: ContentKind, fields: Record<string, unknown>): DbRow {
  const out: DbRow = {};
  for (const [camel, snake] of Object.entries(CONFIG[kind].fields)) if (fields[camel] !== undefined) out[snake] = fields[camel];
  return out;
}

type DbError = { code?: string } | null | undefined;
/** 42501 is what RLS and the guard triggers raise; 23505 a duplicate title, name or slug. Raw database text never reaches the caller. */
function mapError(error: DbError): Result<never> {
  if (error?.code === '42501') return fail('content.error.not_allowed');
  if (error?.code === '23505') return fail('content.error.duplicate');
  return fail('content.error.generic');
}

const invalid = (reason: string): Result<never> => fail(`content.error.${reason}` as LabelKey);

/**
 * Per-event FAQ, venues and information pages through supabase-js, so RLS decides everything:
 * organiser editors and owners (AAL2) write, event members read what is published, others get
 * nothing. Never throws.
 *
 * RLS hides rows instead of failing, so a forbidden update or delete matches zero rows with no
 * error. An update that matches nothing is reported as not allowed (the row is missing or hidden).
 * A delete that matches nothing re-reads the row: still there means denied, gone means there was
 * nothing to delete. A caller who cannot READ the row gets the no-op in that case.
 */
export class ContentRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  // ------------------------------------------------------------------------------ reading

  /** Everything the caller may see of one event, in reading order: four reads in parallel, one set. */
  async listContent(eventId: string): Promise<Result<EventContent>> {
    const [groups, entries, venues, pages] = await Promise.all([
      this.listFaqGroups(eventId),
      this.listFaqEntries(eventId),
      this.listVenues(eventId),
      this.listInfoPages(eventId),
    ]);
    if (!groups.ok) return groups;
    if (!entries.ok) return entries;
    if (!venues.ok) return venues;
    if (!pages.ok) return pages;
    return ok({ faqGroups: groups.value, faqEntries: entries.value, venues: venues.value, infoPages: pages.value });
  }

  // One read per kind, in reading order: each cached table in the attendee app has its own fetcher.
  listFaqGroups(eventId: string) { return this.list<FaqGroup>('faq_group', eventId); }
  listFaqEntries(eventId: string) { return this.list<FaqEntry>('faq_entry', eventId); }
  listVenues(eventId: string) { return this.list<Venue>('venue', eventId); }
  listInfoPages(eventId: string) { return this.list<InfoPage>('info_page', eventId); }

  // -------------------------------------------------------------------------- FAQ groups

  createFaqGroup(scope: Scope, input: { title: string }, options?: CreateOptions) { return this.create<FaqGroup>('faq_group', scope, input, options); }
  updateFaqGroup(id: string, patch: { title?: string }) { return this.update<FaqGroup>('faq_group', id, patch); }
  deleteFaqGroup(id: string) { return this.remove('faq_group', id); }

  // ------------------------------------------------------------------------- FAQ entries

  createFaqEntry(scope: Scope, input: { groupId: string; question: string; answerMd: string }, options?: CreateOptions) {
    if (typeof input.groupId !== 'string' || !input.groupId) return Promise.resolve(invalid('empty'));
    return this.create<FaqEntry>('faq_entry', scope, input, options);
  }
  /** `groupId` moves the entry to another group of the same event (the database rejects another event's group). */
  updateFaqEntry(id: string, patch: { groupId?: string; question?: string; answerMd?: string }) { return this.update<FaqEntry>('faq_entry', id, patch); }
  deleteFaqEntry(id: string) { return this.remove('faq_entry', id); }

  // ----------------------------------------------------------------------------- venues

  createVenue(scope: Scope, input: { name: string; address?: string | null; notesMd?: string | null }, options?: CreateOptions) { return this.create<Venue>('venue', scope, input, options); }
  updateVenue(id: string, patch: { name?: string; address?: string | null; notesMd?: string | null }) { return this.update<Venue>('venue', id, patch); }
  deleteVenue(id: string) { return this.remove('venue', id); }

  // ------------------------------------------------------------------ information pages

  createInfoPage(scope: Scope, input: { slug: string; title: string; bodyMd: string }, options?: CreateOptions) { return this.create<InfoPage>('info_page', scope, input, options); }
  updateInfoPage(id: string, patch: { slug?: string; title?: string; bodyMd?: string }) { return this.update<InfoPage>('info_page', id, patch); }
  deleteInfoPage(id: string) { return this.remove('info_page', id); }

  // ------------------------------------------------------------------ publishing, order

  /** Publish or unpublish one row. Attendees stop seeing an unpublished row at once. */
  async setPublished(kind: ContentKind, id: string, isPublished: boolean): Promise<Result<{ id: string; isPublished: boolean }>> {
    const res = await this.patch(kind, id, { is_published: isPublished });
    return res.ok ? ok({ id, isPublished }) : res;
  }

  /**
   * Gives the rows `sort_order` 0..n-1 in the order of `ids`, one update per row in sequence. NOT atomic:
   * an interrupted call leaves a valid but mixed order that can simply be redone. Stops at the first failure.
   */
  async reorder(kind: ContentKind, eventId: string, ids: string[]): Promise<Result<{ updated: number }>> {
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

  private async list<T>(kind: ContentKind, eventId: string): Promise<Result<T[]>> {
    try {
      const { data, error } = await this.supabase
        .from(CONFIG[kind].table).select(CONFIG[kind].columns).eq('event_id', eventId)
        .order('sort_order').order('created_at').order('id');
      if (error) return mapError(error);
      return ok(((data ?? []) as unknown as DbRow[]).map((r) => toRow<T>(kind, r)));
    } catch {
      return fail('content.error.generic');
    }
  }

  private async create<T>(kind: ContentKind, scope: Scope, input: Record<string, unknown>, options: CreateOptions = {}): Promise<Result<T>> {
    const check = validateContentFields(kind, input);
    if (!check.ok) return invalid(check.reason);
    const payload: DbRow = { organisation_id: scope.organisationId, event_id: scope.eventId, ...toPayload(kind, input) };
    if (options.sortOrder !== undefined) payload.sort_order = options.sortOrder;
    if (options.isPublished !== undefined) payload.is_published = options.isPublished;
    try {
      const { data, error } = await this.supabase.from(CONFIG[kind].table).insert(payload).select(CONFIG[kind].columns);
      if (error) return mapError(error);
      const row = (data as unknown as DbRow[] | null)?.[0];
      return row ? ok(toRow<T>(kind, row)) : fail('content.error.not_allowed');
    } catch {
      return fail('content.error.generic');
    }
  }

  private async update<T>(kind: ContentKind, id: string, patch: Record<string, unknown>): Promise<Result<T>> {
    const check = validateContentFields(kind, patch, { partial: true });
    if (!check.ok) return invalid(check.reason);
    if (kind === 'faq_entry' && 'groupId' in patch && (typeof patch.groupId !== 'string' || !patch.groupId)) return invalid('empty');
    const payload = toPayload(kind, patch);
    if (Object.keys(payload).length === 0) return invalid('empty');
    const res = await this.patch(kind, id, payload);
    return res.ok ? ok(toRow<T>(kind, res.value)) : res;
  }

  /** Update by id and return the stored row. Zero rows means the row is missing or hidden from this caller. */
  private async patch(kind: ContentKind, id: string, payload: DbRow): Promise<Result<DbRow>> {
    try {
      const { data, error } = await this.supabase.from(CONFIG[kind].table).update(payload).eq('id', id).select(CONFIG[kind].columns);
      if (error) return mapError(error);
      const row = (data as unknown as DbRow[] | null)?.[0];
      return row ? ok(row) : fail('content.error.not_allowed');
    } catch {
      return fail('content.error.generic');
    }
  }

  private async remove(kind: ContentKind, id: string): Promise<Result<{ removed: boolean }>> {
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
