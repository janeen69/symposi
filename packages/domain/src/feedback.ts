// Session feedback: limits and the session code format. The database CHECK constraints and the code
// generator are built from these; feedback.test.ts keeps them in step.

export const FEEDBACK_LIMITS = {
  ratingMin: 1,
  ratingMax: 5,
  comment: 2000,
  /** Whole hours after a session ends during which feedback stays open. */
  windowMinHours: 0,
  windowMaxHours: 720,
  windowDefaultHours: 24,
} as const;

/** Upper-case letters and digits without look-alikes (no I, L, O, 0 or 1), so a code can be read off a slide. */
export const FEEDBACK_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const FEEDBACK_CODE_LENGTH = 5;

// ------------------------------------------------------------------ the code gate and the window (device side)

/** What a person typed, made comparable: trimmed, upper case, without spaces and hyphens. */
export const normaliseFeedbackCode = (text: string): string => text.replace(/[\s-]+/g, '').toUpperCase();

/** True when the typed text is the session's code (case, spaces and hyphens do not matter). A missing code never matches. */
export const feedbackCodeMatches = (typed: string, code: string | null | undefined): boolean =>
  !!code && normaliseFeedbackCode(typed) === normaliseFeedbackCode(code) && normaliseFeedbackCode(typed) !== '';

const HOUR_MS = 3_600_000;

/** When feedback opens (the session start) and closes (the session end plus the event's window), as epoch milliseconds. NaN for an unreadable date. */
export function feedbackWindow(session: { startAt: string; endAt: string }, event: { feedbackWindowHours?: number | null }): { opensAt: number; closesAt: number } {
  // An event cached before the setting existed has no value: use the default rather than treating the window as unreadable.
  const hours = typeof event.feedbackWindowHours === 'number' && Number.isFinite(event.feedbackWindowHours) ? event.feedbackWindowHours : FEEDBACK_LIMITS.windowDefaultHours;
  return { opensAt: Date.parse(session.startAt), closesAt: Date.parse(session.endAt) + hours * HOUR_MS };
}

export type FeedbackState =
  /** Before the session starts (or its times are unreadable): nothing to offer. */
  | 'not_open'
  /** Open, and the session's code is not in the cache: ask the person to connect once. */
  | 'no_code_cached'
  /** Open: the code must be entered before the form shows. */
  | 'needs_code'
  /** Open and the person already has feedback: the form opens pre-filled, with no code. */
  | 'open_with_row'
  /** Closed and the person has no feedback. */
  | 'closed'
  /** Closed and the person has feedback: shown read-only. */
  | 'closed_with_row';

/** The single decision the session screen switches on. `now` is the device clock (epoch ms). Both ends are inclusive. */
export function feedbackState(
  now: number,
  session: { startAt: string; endAt: string; feedbackCode?: string | null },
  event: { feedbackWindowHours?: number | null },
  hasOwnFeedback: boolean,
): FeedbackState {
  const { opensAt, closesAt } = feedbackWindow(session, event);
  if (!Number.isFinite(opensAt) || !Number.isFinite(closesAt) || now < opensAt) return 'not_open';
  if (now > closesAt) return hasOwnFeedback ? 'closed_with_row' : 'closed';
  if (hasOwnFeedback) return 'open_with_row';
  return session.feedbackCode ? 'needs_code' : 'no_code_cached';
}

export type FeedbackProblem = { ok: true } | { ok: false; field: 'rating' | 'comment'; reason: 'required' | 'out_of_range' | 'empty' | 'too_long' };

/** Checks a rating and comment before anything is queued. A comment may be absent (null or undefined) but not blank. */
export function validateFeedback(input: { rating: unknown; comment?: string | null }): FeedbackProblem {
  const r = input.rating;
  if (r === undefined || r === null) return { ok: false, field: 'rating', reason: 'required' };
  if (typeof r !== 'number' || !Number.isInteger(r) || r < FEEDBACK_LIMITS.ratingMin || r > FEEDBACK_LIMITS.ratingMax) return { ok: false, field: 'rating', reason: 'out_of_range' };
  const c = input.comment;
  if (c === undefined || c === null) return { ok: true };
  if (!/\S/.test(c)) return { ok: false, field: 'comment', reason: 'empty' };
  if ([...c].length > FEEDBACK_LIMITS.comment) return { ok: false, field: 'comment', reason: 'too_long' };
  return { ok: true };
}
