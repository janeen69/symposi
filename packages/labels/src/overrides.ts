import { LABEL_DEFAULTS, validateLabelOverride } from '@symposi/domain';

/** An override row as read from event_labels (camelCase). */
export type LabelRow = { eventId: string; key: string; value: string };

export type Defaults = Record<string, string>;

/**
 * The overrides of ONE event that are safe to apply. Everything else is ignored, never an
 * error: rows of another event (so a mix-up cannot leak wording), keys this app's registry
 * does not know (a newer or older app version), and values that no longer pass validation
 * (for example a parameter the default does not have).
 */
export function usableOverrides(eventId: string, rows: readonly LabelRow[], defaults: Defaults = LABEL_DEFAULTS): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of rows) {
    if (row.eventId !== eventId) continue;
    if (!validateLabelOverride(row.key, row.value, defaults).ok) continue;
    out.set(row.key, row.value);
  }
  return out;
}
