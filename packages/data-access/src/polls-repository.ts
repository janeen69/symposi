import type { SupabaseClient } from '@supabase/supabase-js';
import { POLL_RESULTS_VISIBILITIES, POLL_STATUSES, validatePollInput, type LabelKey, type PollResultsVisibility, type PollStatus } from '@symposi/domain';
import { fail, ok, type Result } from './result';

/** A poll. Its answers are separate rows (`PollOption`), as in the database and the offline cache. */
export type Poll = {
  id: string; organisationId: string; eventId: string; sessionId: string | null;
  question: string; status: PollStatus; startAt: string | null; endAt: string | null; publishedAt: string | null;
  allowVoteChange: boolean; resultsVisibility: PollResultsVisibility; createdAt: string; updatedAt: string;
};

export type PollOption = { id: string; organisationId: string; eventId: string; pollId: string; label: string; sortOrder: number };

/** The caller's vote in one poll. `id` is the poll id (a person has at most one vote per poll), which is what the offline cache keys its rows by. */
export type PollVote = { id: string; organisationId: string; eventId: string; pollId: string; optionId: string; createdAt: string; updatedAt: string };

/** Votes per answer, in the organiser's order. Counts only. */
export type PollTotal = { optionId: string; votes: number };

/** What an attendee's screens hold of an event's polls: the polls, their answers and the person's own votes. */
export type EventPolls = { polls: Poll[]; options: PollOption[]; votes: PollVote[] };

/** What an editor sets on a poll. Times are ISO strings (UTC) or null. */
export type PollInput = {
  question: string; sessionId: string | null; startAt: string | null; endAt: string | null;
  allowVoteChange: boolean; resultsVisibility: PollResultsVisibility;
};

type DbError = { code?: string; message?: string } | null | undefined;
type DbRow = Record<string, unknown>;

const POLL_COLUMNS = 'id, organisation_id, event_id, session_id, question, status, start_at, end_at, published_at, allow_vote_change, results_visibility, created_at, updated_at';
const OPTION_COLUMNS = 'id, organisation_id, event_id, poll_id, label, sort_order';
const VOTE_COLUMNS = 'organisation_id, event_id, poll_id, option_id, created_at, updated_at';
const iso = (v: unknown) => new Date(v as string).toISOString();
const isoOrNull = (v: unknown) => (v == null ? null : iso(v));

const toPoll = (r: DbRow): Poll => ({
  id: r['id'] as string, organisationId: r['organisation_id'] as string, eventId: r['event_id'] as string,
  sessionId: (r['session_id'] as string | null) ?? null, question: r['question'] as string, status: r['status'] as PollStatus,
  startAt: isoOrNull(r['start_at']), endAt: isoOrNull(r['end_at']), publishedAt: isoOrNull(r['published_at']),
  allowVoteChange: r['allow_vote_change'] === true, resultsVisibility: r['results_visibility'] as PollResultsVisibility,
  createdAt: iso(r['created_at']), updatedAt: iso(r['updated_at']),
});
const toOption = (r: DbRow): PollOption => ({
  id: r['id'] as string, organisationId: r['organisation_id'] as string, eventId: r['event_id'] as string,
  pollId: r['poll_id'] as string, label: r['label'] as string, sortOrder: Number(r['sort_order']),
});
const toVote = (r: DbRow): PollVote => ({
  id: r['poll_id'] as string, organisationId: r['organisation_id'] as string, eventId: r['event_id'] as string,
  pollId: r['poll_id'] as string, optionId: r['option_id'] as string, createdAt: iso(r['created_at']), updatedAt: iso(r['updated_at']),
});

/** A request that never reached the server, or whose answer never came back. supabase-js reports it as an error with no code. */
function isNetworkFailure(error: DbError): boolean {
  return !!error && !error.code && /fetch|network|load failed|failed to|timeout|abort/i.test(error.message ?? '');
}

/** The refusals the voting and totals functions raise, by their message. Raw text never reaches callers. */
const FUNCTION_ERRORS: Record<string, LabelKey> = {
  poll_not_found: 'polls.error.not_found',
  poll_not_open: 'polls.error.not_open',
  poll_closed: 'polls.error.closed',
  poll_already_voted: 'polls.error.already_voted',
  poll_bad_option: 'polls.error.not_counted',
  poll_results_hidden: 'polls.error.results_hidden',
};

function mapFunctionError(error: DbError, fallback: LabelKey): Result<never> {
  if (isNetworkFailure(error)) return fail('polls.needs_connection');
  const key = Object.keys(FUNCTION_ERRORS).find((k) => error?.message?.includes(k));
  return fail(key ? FUNCTION_ERRORS[key] : fallback);
}

function mapReadError(error: DbError): Result<never> {
  if (isNetworkFailure(error)) return fail('polls.needs_connection');
  return fail(error?.code === '42501' ? 'content.error.not_allowed' : 'polls.error.load');
}

/** A write by an editor: 23514 is a rule of the poll (fewer than two answers, frozen answers), 42501 a denied write. */
function mapWriteError(error: DbError, rule: LabelKey = 'polls.manage.error.save'): Result<never> {
  if (isNetworkFailure(error)) return fail('polls.needs_connection');
  if (error?.code === '42501') return fail('content.error.not_allowed');
  if (error?.code === '23514') return fail(rule);
  return fail('polls.manage.error.save');
}

/**
 * Polls through supabase-js, so RLS decides: attendees and speakers read published and ended polls, organisers
 * read all of them and editors write. A vote and the totals go through functions that return the server's refusal
 * by label key. Voting is online only: a request that cannot reach the server is reported as
 * `polls.needs_connection` and nothing is queued. Never throws.
 */
export class PollsRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  /** The polls of one event the caller may read, in creation order. */
  async list(eventId: string): Promise<Result<Poll[]>> {
    try {
      const { data, error } = await this.supabase.from('polls').select(POLL_COLUMNS).eq('event_id', eventId).order('created_at').order('id');
      if (error) return mapReadError(error);
      return ok(((data ?? []) as DbRow[]).map(toPoll));
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** The answers of the event's polls the caller may read, in each poll's order. */
  async listOptions(eventId: string): Promise<Result<PollOption[]>> {
    try {
      const { data, error } = await this.supabase.from('poll_options').select(OPTION_COLUMNS).eq('event_id', eventId).order('poll_id').order('sort_order').order('id');
      if (error) return mapReadError(error);
      return ok(((data ?? []) as DbRow[]).map(toOption));
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** The caller's own votes in one event. Filtered by the caller's id so nothing else is ever held on the device. */
  async listOwnVotes(eventId: string): Promise<Result<PollVote[]>> {
    try {
      const { data: auth } = await this.supabase.auth.getSession();
      const userId = auth.session?.user.id;
      if (!userId) return fail('content.error.not_allowed');
      const { data, error } = await this.supabase.from('poll_votes').select(VOTE_COLUMNS).eq('event_id', eventId).eq('user_id', userId).order('created_at').order('poll_id');
      if (error) return mapReadError(error);
      return ok(((data ?? []) as DbRow[]).map(toVote));
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** The three tables of an event together (the network-only read; the attendee cache reads them one by one). */
  async listEventPolls(eventId: string): Promise<Result<EventPolls>> {
    const [polls, options, votes] = await Promise.all([this.list(eventId), this.listOptions(eventId), this.listOwnVotes(eventId)]);
    if (!polls.ok) return polls;
    if (!options.ok) return options;
    if (!votes.ok) return votes;
    return ok({ polls: polls.value, options: options.value, votes: votes.value });
  }

  /** Casts or changes the caller's vote. Repeating the same answer succeeds and changes nothing. Returns the stored vote. */
  async vote(pollId: string, optionId: string): Promise<Result<PollVote>> {
    if (!pollId || !optionId) return fail('content.error.empty');
    try {
      const { data, error } = await this.supabase.rpc('cast_poll_vote', { p_poll: pollId, p_option: optionId });
      if (error) return mapFunctionError(error, 'polls.error.not_counted');
      return ok(toVote(data as DbRow));
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** The votes per answer, if the poll's rule lets the caller see them (organisers always). */
  async results(pollId: string): Promise<Result<PollTotal[]>> {
    if (!pollId) return fail('content.error.empty');
    try {
      const { data, error } = await this.supabase.rpc('poll_results', { p_poll: pollId });
      if (error) return mapFunctionError(error, 'polls.error.results_hidden');
      return ok(((data ?? []) as DbRow[]).map((r) => ({ optionId: r['option_id'] as string, votes: Number(r['votes']) })));
    } catch {
      return fail('polls.needs_connection');
    }
  }

  // ------------------------------------------------------------------ organiser writes (editors and owners; RLS decides)

  /** Creates a draft poll with its answers in the given order. If the answers cannot be saved the new poll is removed again. */
  async create(scope: { organisationId: string; eventId: string }, input: PollInput, options: readonly string[]): Promise<Result<Poll>> {
    const problem = validatePollInput({ question: input.question, options, startAt: input.startAt, endAt: input.endAt });
    if (problem) return fail(problem);
    if (!POLL_RESULTS_VISIBILITIES.includes(input.resultsVisibility)) return fail('polls.manage.error.save');
    try {
      const { data, error } = await this.supabase.from('polls')
        .insert({ organisation_id: scope.organisationId, event_id: scope.eventId, ...toColumns(input) }).select(POLL_COLUMNS).single();
      if (error) return mapWriteError(error);
      const poll = toPoll(data as DbRow);
      const saved = await this.setOptions(poll, options);
      if (!saved.ok) {
        await this.supabase.from('polls').delete().eq('id', poll.id);
        return saved;
      }
      return ok(poll);
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** Changes a poll's question, link, times and settings (not its state or answers). */
  async update(pollId: string, input: PollInput): Promise<Result<Poll>> {
    if (!pollId) return fail('content.error.empty');
    const problem = validatePollInput({ question: input.question, options: ['x', 'y'], startAt: input.startAt, endAt: input.endAt });
    if (problem) return fail(problem);
    if (!POLL_RESULTS_VISIBILITIES.includes(input.resultsVisibility)) return fail('polls.manage.error.save');
    try {
      const { data, error } = await this.supabase.from('polls').update(toColumns(input)).eq('id', pollId).select(POLL_COLUMNS);
      if (error) return mapWriteError(error);
      const rows = (data ?? []) as DbRow[];
      return rows.length === 1 ? ok(toPoll(rows[0])) : fail('content.error.not_allowed');
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** Moves a poll to any of the four states. A poll with fewer than two answers cannot leave draft. */
  async setStatus(pollId: string, status: PollStatus): Promise<Result<Poll>> {
    if (!pollId || !POLL_STATUSES.includes(status)) return fail('content.error.empty');
    try {
      const { data, error } = await this.supabase.from('polls').update({ status }).eq('id', pollId).select(POLL_COLUMNS);
      if (error) return mapWriteError(error, 'polls.manage.error.options_min');
      const rows = (data ?? []) as DbRow[];
      return rows.length === 1 ? ok(toPoll(rows[0])) : fail('content.error.not_allowed');
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /**
   * Replaces a poll's answers with these, in this order. Only a poll that has never been published accepts it
   * (the database refuses otherwise). Not atomic: a failure part-way leaves a draft whose answers can be saved again.
   */
  async setOptions(poll: Pick<Poll, 'id' | 'organisationId' | 'eventId'>, labels: readonly string[]): Promise<Result<PollOption[]>> {
    const problem = validatePollInput({ question: 'x', options: labels });
    if (problem) return fail(problem);
    try {
      const removed = await this.supabase.from('poll_options').delete().eq('poll_id', poll.id);
      if (removed.error) return mapWriteError(removed.error);
      const { data, error } = await this.supabase.from('poll_options')
        .insert(labels.map((label, i) => ({ organisation_id: poll.organisationId, event_id: poll.eventId, poll_id: poll.id, label: label.trim(), sort_order: i })))
        .select(OPTION_COLUMNS);
      if (error) return mapWriteError(error);
      return ok(((data ?? []) as DbRow[]).map(toOption).sort((a, b) => a.sortOrder - b.sortOrder));
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** Corrects the wording of one answer. Allowed in any state. */
  async renameOption(optionId: string, label: string): Promise<Result<PollOption>> {
    if (!optionId) return fail('content.error.empty');
    const problem = validatePollInput({ question: 'x', options: [label, 'y'] });
    if (problem) return fail(problem);
    try {
      const { data, error } = await this.supabase.from('poll_options').update({ label: label.trim() }).eq('id', optionId).select(OPTION_COLUMNS);
      if (error) return mapWriteError(error);
      const rows = (data ?? []) as DbRow[];
      return rows.length === 1 ? ok(toOption(rows[0])) : fail('content.error.not_allowed');
    } catch {
      return fail('polls.needs_connection');
    }
  }

  /** Deletes a poll with its answers and votes. */
  async remove(pollId: string): Promise<Result<{ id: string }>> {
    if (!pollId) return fail('content.error.empty');
    try {
      const { data, error } = await this.supabase.from('polls').delete().eq('id', pollId).select('id');
      if (error) return mapWriteError(error);
      return ((data ?? []) as DbRow[]).length === 1 ? ok({ id: pollId }) : fail('content.error.not_allowed');
    } catch {
      return fail('polls.needs_connection');
    }
  }
}

const toColumns = (input: PollInput) => ({
  question: input.question.trim(),
  session_id: input.sessionId,
  start_at: input.startAt,
  end_at: input.endAt,
  allow_vote_change: input.allowVoteChange,
  results_visibility: input.resultsVisibility,
});
