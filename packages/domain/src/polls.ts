// Polls: the value lists and limits shared by the database (CHECK constraints are built from these) and the
// apps. polls.test.ts keeps them in step with the migrations.

/** A poll's state. An organiser editor can move a poll between any two. Attendees see published and ended only. */
export const POLL_STATUSES = ['draft', 'published', 'ended', 'archived'] as const;
export type PollStatus = (typeof POLL_STATUSES)[number];

/** The states attendees can read. */
export const POLL_ATTENDEE_STATUSES = ['published', 'ended'] as const satisfies readonly PollStatus[];

/** When attendees may see a poll's totals. Organisers always may. */
export const POLL_RESULTS_VISIBILITIES = ['never', 'after_close', 'after_vote', 'always'] as const;
export type PollResultsVisibility = (typeof POLL_RESULTS_VISIBILITIES)[number];

export const POLL_LIMITS = {
  question: 300,
  option: 200,
  optionsMin: 2,
  optionsMax: 20,
} as const;

// ------------------------------------------------------------------ state of a poll (device side)
// The server decides every vote and every totals request. These helpers only choose what to show and whether to
// ask, from the cached poll, the person's own vote and the device clock.

export type PollTimes = {
  status: PollStatus;
  startAt?: string | null;
  endAt?: string | null;
  /** When the poll was first published. */
  publishedAt?: string | null;
};

const time = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};

/** When the poll opens: its start time, or the time it was first published when it has none. Null when neither is known. */
export const pollOpensAt = (poll: PollTimes): number | null => time(poll.startAt) ?? time(poll.publishedAt);

/** Ended by hand, or its end time has passed. (Whether the poll is visible at all is a separate question.) */
export const pollIsClosed = (now: number, poll: PollTimes): boolean => {
  if (poll.status === 'ended') return true;
  const end = time(poll.endAt);
  return end !== null && end <= now;
};

export type PollState =
  /** Published but its start time has not come. */
  | 'not_open'
  | 'open'
  | 'open_voted'
  | 'closed'
  | 'closed_voted'
  /** A draft or an archived poll: attendees never get one, so there is nothing to show. */
  | 'unavailable';

/** What an attendee's screen shows for a poll. */
export function pollState(now: number, poll: PollTimes, hasVoted: boolean): PollState {
  if (poll.status !== 'published' && poll.status !== 'ended') return 'unavailable';
  if (pollIsClosed(now, poll)) return hasVoted ? 'closed_voted' : 'closed';
  const opens = pollOpensAt(poll);
  if (opens !== null && opens > now) return 'not_open';
  return hasVoted ? 'open_voted' : 'open';
}

export type PollResultsPolicy = 'show' | 'hidden_always' | 'hidden_until_closed' | 'hidden_until_voted';

/** Whether the totals may be asked for, or which label explains why not. Mirrors the server's rule; the server decides. */
export function pollResultsPolicy(now: number, poll: PollTimes & { resultsVisibility: PollResultsVisibility }, hasVoted: boolean): PollResultsPolicy {
  if (pollState(now, poll, hasVoted) === 'unavailable') return 'hidden_always';
  switch (poll.resultsVisibility) {
    case 'always':
      return 'show';
    case 'after_close':
      return pollIsClosed(now, poll) ? 'show' : 'hidden_until_closed';
    case 'after_vote':
      return hasVoted ? 'show' : 'hidden_until_voted';
    default:
      return 'hidden_always';
  }
}

/** Open for a vote or a change of vote, as far as the device can tell. */
export const pollAcceptsVote = (state: PollState, allowVoteChange: boolean): boolean =>
  state === 'open' || (state === 'open_voted' && allowVoteChange);

/** The poll's own order for lists: by when it opens (unknown last), then by creation. */
export const comparePollsByOpening = (a: PollTimes & { createdAt?: string }, b: PollTimes & { createdAt?: string }): number => {
  const oa = pollOpensAt(a) ?? Number.POSITIVE_INFINITY;
  const ob = pollOpensAt(b) ?? Number.POSITIVE_INFINITY;
  if (oa !== ob) return oa < ob ? -1 : 1;
  return (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
};

// ------------------------------------------------------------------ input checks (organiser editor)

export type PollInputProblem =
  | 'polls.manage.error.question_required'
  | 'polls.manage.error.question_too_long'
  | 'polls.manage.error.option_required'
  | 'polls.manage.error.option_too_long'
  | 'polls.manage.error.options_min'
  | 'polls.manage.error.options_max'
  | 'polls.manage.error.end_before_start';

/** The first problem with a poll about to be saved, or null. Checked before any request is sent. */
export function validatePollInput(input: { question: string; options: readonly string[]; startAt?: string | null; endAt?: string | null }): PollInputProblem | null {
  const question = input.question.trim();
  if (!question) return 'polls.manage.error.question_required';
  if (question.length > POLL_LIMITS.question) return 'polls.manage.error.question_too_long';
  if (input.options.some((o) => !o.trim())) return 'polls.manage.error.option_required';
  if (input.options.some((o) => o.trim().length > POLL_LIMITS.option)) return 'polls.manage.error.option_too_long';
  if (input.options.length < POLL_LIMITS.optionsMin) return 'polls.manage.error.options_min';
  if (input.options.length > POLL_LIMITS.optionsMax) return 'polls.manage.error.options_max';
  const start = time(input.startAt);
  const end = time(input.endAt);
  if (start !== null && end !== null && end <= start) return 'polls.manage.error.end_before_start';
  return null;
}
