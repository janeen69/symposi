import type { SupabaseClient } from '@supabase/supabase-js';
import { validateLabelOverride } from '@symposi/domain';
import type { LabelRow } from '@symposi/labels';
import { fail, fromDbError, ok, type Result } from './result';

type DbRow = { event_id: string; key: string; value: string };
const toRow = (r: DbRow): LabelRow => ({ eventId: r.event_id, key: r.key, value: r.value });
const COLUMNS = 'event_id, key, value';

/**
 * Per-event label overrides through supabase-js, so RLS decides everything: organiser editors
 * (AAL2) write, event members read, others get nothing. Never throws.
 *
 * RLS hides rows instead of failing, so a forbidden update or delete matches zero rows and
 * raises no error. resetOverride therefore re-reads on zero rows to tell "denied" from
 * "there was nothing to reset". Limit: a caller who cannot READ the override (an organiser at
 * AAL1, an organiser of another event) gets `removed: false`, because for them "denied" and
 * "nothing there" are indistinguishable. Nothing is removed and nothing is revealed; apps only
 * offer reset for overrides they listed, which an authorised editor can always see.
 */
export class LabelsRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  /** The complete current override set of one event, in one request (the unit an offline cache replaces wholesale). */
  async listOverrides(eventId: string): Promise<Result<LabelRow[]>> {
    try {
      const { data, error } = await this.supabase.from('event_labels').select(COLUMNS).eq('event_id', eventId).order('key');
      if (error) return fromDbError(error, 'labels.error.not_allowed', 'labels.error.generic');
      return ok((data as DbRow[]).map(toRow));
    } catch {
      return fail('labels.error.generic');
    }
  }

  /** Validates against the registry first (unknown key, blank, too long, control characters, bad placeholder), then upserts on (event_id, key). */
  async saveOverride(scope: { organisationId: string; eventId: string }, key: string, value: string): Promise<Result<LabelRow>> {
    const check = validateLabelOverride(key, value);
    if (!check.ok) return fail(`labels.error.${check.reason}`);
    try {
      const { data, error } = await this.supabase
        .from('event_labels')
        .upsert({ organisation_id: scope.organisationId, event_id: scope.eventId, key, value }, { onConflict: 'event_id,key' })
        .select(COLUMNS);
      if (error) return fromDbError(error, 'labels.error.not_allowed', 'labels.error.generic');
      const row = (data as DbRow[] | null)?.[0];
      return row ? ok(toRow(row)) : fail('labels.error.not_allowed');
    } catch {
      return fail('labels.error.generic');
    }
  }

  /** Deletes the override so readers see the default again. Resetting a label that has no override succeeds as a no-op. */
  async resetOverride(eventId: string, key: string): Promise<Result<{ removed: boolean }>> {
    try {
      const { data, error } = await this.supabase.from('event_labels').delete().eq('event_id', eventId).eq('key', key).select('key');
      if (error) return fromDbError(error, 'labels.error.not_allowed', 'labels.error.generic');
      if (data && data.length > 0) return ok({ removed: true });
      // Zero rows: either nothing was overridden, or RLS hid the row from this caller's delete.
      const still = await this.supabase.from('event_labels').select('key').eq('event_id', eventId).eq('key', key);
      if (still.error) return fromDbError(still.error, 'labels.error.not_allowed', 'labels.error.generic');
      return still.data && still.data.length > 0 ? fail('labels.error.not_allowed') : ok({ removed: false });
    } catch {
      return fail('labels.error.generic');
    }
  }
}
