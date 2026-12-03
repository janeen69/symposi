import { LABEL_DEFAULTS } from '@symposi/domain';
import { interpolate } from './interpolate';
import { type Defaults, type LabelRow, usableOverrides } from './overrides';

export interface EventLabelResolver {
  readonly eventId: string;
  /** Override, then default, then the key itself. Never empty (unless the key is), never throws. */
  t(key: string, params?: Record<string, unknown>): string;
}

/**
 * Resolves labels for exactly one event. Rows that belong to another event are ignored, so an
 * attendee who belongs to several events gets each event's own wording only in that event.
 * Text is plain text: nothing here parses markup; render the result as text.
 */
export function createEventLabelResolver(eventId: string, rows: readonly LabelRow[] = [], defaults: Defaults = LABEL_DEFAULTS): EventLabelResolver {
  const overrides = usableOverrides(eventId, rows, defaults);
  return {
    eventId,
    t(key, params) {
      const text = overrides.get(key) ?? (Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : key);
      return interpolate(text, params);
    },
  };
}
