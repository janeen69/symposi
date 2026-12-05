// The label registry: the single source of truth for every attendee-facing string key and its
// English default. The database stores only per-event OVERRIDES (event_labels); no row means
// "use the default". Add new namespaces by spreading their map into LABEL_DEFAULTS.
import { AUTH_LABELS } from './auth';
import { CONTENT_LABELS } from './content';
import { FEEDBACK_LABELS } from './feedback';
import { LABELS_ERROR_LABELS } from './labels';
import { MANAGE_LABELS } from './manage';
import { POLLS_LABELS } from './polls';
import { SCHEDULE_LABELS } from './schedule';
import { SHELL_LABELS } from './shell';

export const LABEL_DEFAULTS = { ...AUTH_LABELS, ...LABELS_ERROR_LABELS, ...CONTENT_LABELS, ...FEEDBACK_LABELS, ...MANAGE_LABELS, ...POLLS_LABELS, ...SCHEDULE_LABELS, ...SHELL_LABELS } as const;
export type LabelKey = keyof typeof LABEL_DEFAULTS;
export const LABEL_KEYS = Object.keys(LABEL_DEFAULTS) as LabelKey[];

/** namespace.group.name, lower case with underscores. Mirrored in the event_labels CHECK (a unit test compares them). */
export const LABEL_KEY_PATTERN = /^[a-z][a-z0-9_]*([.][a-z][a-z0-9_]*)+$/;
export const LABEL_KEY_MAX_LENGTH = 100;
export const LABEL_VALUE_MAX_LENGTH = 2000;

/**
 * Keys that belong to the organiser's own screens (any key with a `manage` segment) or report their
 * save errors (`content.error.*`, `labels.error.*`). They are not per-event attendee wording.
 */
export const isOrganiserLabelKey = (key: string): boolean =>
  key.split('.').includes('manage') || key.startsWith('content.error.') || key.startsWith('labels.error.');

/** The keys an organiser may reword for an event: every key except the organiser's own (see isOrganiserLabelKey). */
export const ATTENDEE_LABEL_KEYS: LabelKey[] = LABEL_KEYS.filter((k) => !isOrganiserLabelKey(k));

export const isLabelKey = (value: unknown): value is LabelKey =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(LABEL_DEFAULTS, value);

const PLACEHOLDER = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/** The distinct `{{param}}` names in a text, in order of first appearance. */
export function paramsOf(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))];
}

/** The parameters an override of this key may use: exactly those in its default. */
export const labelParams = (key: LabelKey): string[] => paramsOf(LABEL_DEFAULTS[key]);

export type LabelValidation =
  | { ok: true }
  | { ok: false; reason: 'unknown_key' | 'empty' | 'too_long' | 'control_chars' | 'bad_placeholder'; detail?: string };

// Control characters except tab, line feed and carriage return (help text may span lines).
// eslint-disable-next-line no-control-regex -- intentional: this check exists to reject control characters
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/**
 * Checks a proposed override before it is saved. Parameters may be dropped but never added.
 * Length counts characters (code points) like the database, not UTF-16 units. `defaults`
 * is the registry to check against (the real one unless a test supplies another).
 */
export function validateLabelOverride(key: string, value: string, defaults: Record<string, string> = LABEL_DEFAULTS): LabelValidation {
  if (!Object.prototype.hasOwnProperty.call(defaults, key)) return { ok: false, reason: 'unknown_key' };
  if (!/\S/.test(value)) return { ok: false, reason: 'empty' };
  if ([...value].length > LABEL_VALUE_MAX_LENGTH) return { ok: false, reason: 'too_long' };
  if (CONTROL_CHARS.test(value)) return { ok: false, reason: 'control_chars' };
  const allowed = new Set(paramsOf(defaults[key]));
  const unknown = paramsOf(value).find((p) => !allowed.has(p));
  if (unknown) return { ok: false, reason: 'bad_placeholder', detail: unknown };
  return { ok: true };
}

/**
 * Self-check for a set of defaults: key format and length, no key that is a prefix of another
 * (dotted keys become nested objects, so one name cannot be both text and a group), and no
 * blank default. Returns human-readable problems; empty means the registry is sound.
 */
export function registryIssues(defaults: Record<string, string>): string[] {
  const keys = Object.keys(defaults);
  const issues: string[] = [];
  for (const key of keys) {
    if (!LABEL_KEY_PATTERN.test(key) || key.length > LABEL_KEY_MAX_LENGTH) issues.push(`malformed key: ${key}`);
    if (!/\S/.test(defaults[key])) issues.push(`blank default: ${key}`);
    const child = keys.find((other) => other.startsWith(`${key}.`));
    if (child) issues.push(`${key} is a prefix of ${child}`);
  }
  return issues;
}
