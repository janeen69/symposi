// Limits and patterns for per-event content (FAQ, venues, information pages). The database
// CHECK constraints are built from these constants and a unit test compares them with the
// migration SQL, so the database and the validators cannot drift.
export const CONTENT_LIMITS = {
  faqGroupTitle: 120,
  faqQuestion: 300,
  faqAnswer: 10000,
  venueName: 120,
  venueAddress: 500,
  venueNotes: 10000,
  pageTitle: 160,
  pageBody: 20000,
  slug: 60,
} as const;

/** Lower-case letters and digits in groups joined by single hyphens. No backslashes, so it survives template literals. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---------------------------------------------------------------------------- validators

export type ContentKind = 'faq_group' | 'faq_entry' | 'venue' | 'info_page';
export type TextProblem = 'empty' | 'too_long' | 'control_chars' | 'line_breaks' | 'bad_slug';
export type TextValidation = { ok: true } | { ok: false; reason: TextProblem };

// Control characters other than tab, line feed and carriage return (multi-line text may span lines).
// eslint-disable-next-line no-control-regex -- intentional: this check exists to reject control characters
const CONTROL_EXCEPT_WHITESPACE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
// Single-line text: any control character at all.
// eslint-disable-next-line no-control-regex -- intentional: this check exists to reject control characters
const ANY_CONTROL = /[\u0000-\u001F\u007F]/;

/** Length in characters (code points), as the database counts, not UTF-16 units. */
export const charLength = (value: string): number => [...value].length;

/**
 * Plain text shown as text, never as markup. `multiline` allows line breaks (an address);
 * otherwise a line break is `line_breaks` and any other control character `control_chars`.
 * Blank values are `empty`: the database rejects them too (leave an optional field out instead).
 */
export function validatePlainText(value: string, max: number, options: { multiline?: boolean } = {}): TextValidation {
  if (!/\S/.test(value)) return { ok: false, reason: 'empty' };
  if (charLength(value) > max) return { ok: false, reason: 'too_long' };
  if (options.multiline) {
    if (CONTROL_EXCEPT_WHITESPACE.test(value)) return { ok: false, reason: 'control_chars' };
  } else {
    if (/[\r\n]/.test(value)) return { ok: false, reason: 'line_breaks' };
    if (ANY_CONTROL.test(value)) return { ok: false, reason: 'control_chars' };
  }
  return { ok: true };
}

/**
 * Markdown source before saving. HTML-looking text is accepted because it is rendered
 * literally (see packages/content); only size and control characters are checked.
 */
export function validateMarkdownSource(value: string, max: number): TextValidation {
  return validatePlainText(value, max, { multiline: true });
}

export function validateSlug(value: string): TextValidation {
  return SLUG_PATTERN.test(value) && charLength(value) <= CONTENT_LIMITS.slug ? { ok: true } : { ok: false, reason: 'bad_slug' };
}

export type FieldRule = { kind: 'line' | 'text' | 'markdown' | 'slug'; max: number; optional?: boolean };

/** The checked fields of each content kind (camelCase, as the repository receives them). */
export const CONTENT_FIELDS: Record<ContentKind, Record<string, FieldRule>> = {
  faq_group: { title: { kind: 'line', max: CONTENT_LIMITS.faqGroupTitle } },
  faq_entry: {
    question: { kind: 'line', max: CONTENT_LIMITS.faqQuestion },
    answerMd: { kind: 'markdown', max: CONTENT_LIMITS.faqAnswer },
  },
  venue: {
    name: { kind: 'line', max: CONTENT_LIMITS.venueName },
    address: { kind: 'text', max: CONTENT_LIMITS.venueAddress, optional: true },
    notesMd: { kind: 'markdown', max: CONTENT_LIMITS.venueNotes, optional: true },
  },
  info_page: {
    slug: { kind: 'slug', max: CONTENT_LIMITS.slug },
    title: { kind: 'line', max: CONTENT_LIMITS.pageTitle },
    bodyMd: { kind: 'markdown', max: CONTENT_LIMITS.pageBody },
  },
};

export type ContentFieldValidation = { ok: true } | { ok: false; field: string; reason: TextProblem };

/**
 * Validates the fields a create or update supplies. For a create, every required field must be
 * present (`partial` false); for an update, only the fields given are checked (`partial` true).
 * `null` is allowed for optional fields only. Unknown fields are ignored.
 */
export function validateContentFields(kind: ContentKind, fields: Record<string, unknown>, options: { partial?: boolean } = {}): ContentFieldValidation {
  return validateFieldRules(CONTENT_FIELDS[kind], fields, options);
}

/** Checks `fields` against a table of rules; the shared core of the content and schedule validators. */
export function validateFieldRules(rules: Record<string, FieldRule>, fields: Record<string, unknown>, options: { partial?: boolean } = {}): ContentFieldValidation {
  for (const [field, rule] of Object.entries(rules)) {
    const value = fields[field];
    if (value === undefined) {
      if (!options.partial && !rule.optional) return { ok: false, field, reason: 'empty' };
      continue;
    }
    if (value === null) {
      if (!rule.optional) return { ok: false, field, reason: 'empty' };
      continue;
    }
    if (typeof value !== 'string') return { ok: false, field, reason: 'empty' };
    const result =
      rule.kind === 'slug' ? validateSlug(value)
      : rule.kind === 'markdown' ? validateMarkdownSource(value, rule.max)
      : validatePlainText(value, rule.max, { multiline: rule.kind === 'text' });
    if (!result.ok) return { ok: false, field, reason: result.reason };
  }
  return { ok: true };
}
