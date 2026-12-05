import { DestroyRef, Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Poll, PollOption, PollTotal, PollVote, Result } from '@symposi/data-access';
import { comparePollsByOpening, pollAcceptsVote, pollOpensAt, pollResultsPolicy, pollState, type LabelKey, type PollResultsPolicy, type PollState } from '@symposi/domain';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, type PollsResult } from './cached-reads';
import type { ContentState } from './event-content';
import { NETWORK } from './network';
import { POLLS_REPOSITORY } from './symposi';

/** A poll as an attendee's screen shows it: its answers in the organiser's order, the person's vote and what they may do. */
export type PollView = {
  poll: Poll;
  options: PollOption[];
  /** The answer the person voted for, or null. */
  votedOptionId: string | null;
  state: PollState;
  /** Whether the totals may be asked for now, or why not. The server decides; this only avoids a pointless request. */
  resultsPolicy: PollResultsPolicy;
  /** The device thinks a vote (or a change of vote) would be accepted. */
  acceptsVote: boolean;
};

const MAX_TIMER = 2 ** 31 - 1;

/**
 * The open event's polls for the attendee screens: the polls, their answers and the person's own votes, read from the
 * offline cache (so they show offline, read-only) with the person's accepted votes applied on top. Voting and totals
 * are online only: they are direct requests, never queued, and a request that cannot reach the server is reported as
 * `polls.needs_connection`. Totals are held in memory only and never stored. Follows the open event by itself and
 * empties when another event (or none) opens.
 */
@Injectable({ providedIn: 'root' })
export class PollStore {
  private readonly reads = inject(CACHED_READS);
  private readonly active = inject(ActiveEventStore);
  private readonly network = inject(NETWORK);
  private readonly injector = inject(Injector);

  private readonly result = signal<PollsResult | null>(null);
  /** Votes the server accepted in this session of the app: shown at once and kept over a refresh that was already under way. */
  private readonly acked = signal<Record<string, PollVote>>({});
  private readonly errors = signal<Record<string, LabelKey>>({});
  private readonly totalsByPoll = signal<Record<string, PollTotal[]>>({});
  private readonly resultErrors = signal<Record<string, LabelKey>>({});
  private readonly now = signal(Date.now());
  private readonly sending = new Map<string, Promise<Result<PollVote>>>();
  private eventId: string | null = null;
  private unsubscribe: (() => void) | null = null;
  private generation = 0;

  /** The last request could not reach the server. Cleared by the next success or when the device is back online. */
  readonly connectionLost = signal(false);
  /** Polls whose vote or totals request is in flight. */
  readonly busy = signal<Record<string, boolean>>({});

  readonly refreshing = computed(() => this.result()?.refreshing ?? false);
  readonly lastRefreshedAt = computed(() => this.result()?.lastRefreshedAt ?? null);
  readonly nextRefreshAllowedAt = computed(() => this.result()?.nextRefreshAllowedAt ?? null);
  /** Voting and totals need a connection and there is none (the cache is still shown). */
  readonly needsConnection = computed(() => this.connectionLost() || !!this.result()?.offline);
  readonly state = computed<ContentState>(() => {
    const r = this.result();
    if (!r) return 'loading';
    if (r.lastRefreshedAt !== null) return 'ready';
    if (r.refreshing) return 'loading';
    if (r.offline) return 'offline';
    return r.error ? 'error' : 'loading';
  });
  /** The last refresh failed but stored polls are shown. */
  readonly failed = computed(() => !!this.result()?.error && this.lastRefreshedAt() !== null);

  /** The polls an attendee can see (published and ended), in the order they open. A draft or archived poll an organiser-attendee can read is never shown here. */
  readonly views = computed<PollView[]>(() => {
    const data = this.result()?.data;
    if (!data) return [];
    const now = this.now();
    const out: PollView[] = [];
    for (const poll of [...data.polls].sort(comparePollsByOpening)) {
      const votedOptionId = this.voteOf(poll.id)?.optionId ?? null;
      const state = pollState(now, poll, votedOptionId !== null);
      if (state === 'unavailable') continue;
      out.push({
        poll,
        options: data.options.filter((o) => o.pollId === poll.id).sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
        votedOptionId, state,
        resultsPolicy: pollResultsPolicy(now, poll, votedOptionId !== null),
        acceptsVote: pollAcceptsVote(state, poll.allowVoteChange),
      });
    }
    return out;
  });

  constructor() {
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector: this.injector });
    // Wake up when a poll is due to open or close, so a screen that is already showing it changes without a tap.
    effect((onCleanup) => {
      const now = this.now();
      let next = Number.POSITIVE_INFINITY;
      for (const p of this.result()?.data.polls ?? []) {
        for (const t of [pollOpensAt(p), p.endAt ? Date.parse(p.endAt) : null]) if (t !== null && !Number.isNaN(t) && t > now && t < next) next = t;
      }
      if (!Number.isFinite(next)) return;
      const timer = setTimeout(() => this.now.set(Date.now()), Math.min(next - now + 20, MAX_TIMER));
      onCleanup(() => clearTimeout(timer));
    }, { injector: this.injector });
    const off = this.network.onOnline(() => this.connectionLost.set(false));
    inject(DestroyRef).onDestroy(off);
  }

  /** One poll as the screen shows it, or null (not in this event, or not visible to attendees). */
  view(pollId: string): PollView | null {
    return this.views().find((v) => v.poll.id === pollId) ?? null;
  }

  /** The polls linked to a session. */
  forSession(sessionId: string): PollView[] {
    return this.views().filter((v) => v.poll.sessionId === sessionId);
  }

  /** The label key of the last refused vote on this poll, until the next vote. */
  error(pollId: string): LabelKey | null {
    return this.errors()[pollId] ?? null;
  }

  /** The totals last fetched for a poll in this visit of the app (never stored), in the organiser's order. */
  totals(pollId: string): PollTotal[] | null {
    return this.totalsByPoll()[pollId] ?? null;
  }

  /** The label key of the last refused request for totals. */
  resultsError(pollId: string): LabelKey | null {
    return this.resultErrors()[pollId] ?? null;
  }

  /** The refresh button. Refused, with no request, inside the tables' minimum interval. */
  async refresh(): Promise<void> {
    const id = this.eventId;
    if (!id) return;
    const generation = this.generation;
    this.result.update((r) => (r ? { ...r, refreshing: true } : r));
    const next = await this.reads.refreshPolls(id);
    if (generation !== this.generation) return;
    this.land(next);
  }

  /**
   * Casts or changes the person's vote. Needs a connection: with none, nothing is sent and nothing is queued. A second
   * tap while the first is in flight shares its answer. On success the vote shows at once and is written to the cache.
   * A refusal is kept in `error()` and the earlier vote stays.
   */
  vote(pollId: string, optionId: string): Promise<Result<PollVote>> {
    const running = this.sending.get(pollId);
    if (running) return running;
    const run = this.sendVote(pollId, optionId).finally(() => {
      this.sending.delete(pollId);
      this.setBusy(pollId, false);
    });
    this.sending.set(pollId, run);
    return run;
  }

  /**
   * Asks the server for a poll's totals, only when the cached poll and the person's vote say they may be shown.
   * Otherwise nothing is sent and the label key of the reason comes back.
   */
  async loadResults(pollId: string): Promise<Result<PollTotal[]>> {
    const view = this.view(pollId);
    const fail = (labelKey: LabelKey): Result<never> => {
      this.resultErrors.update((e) => ({ ...e, [pollId]: labelKey }));
      return { ok: false, labelKey };
    };
    if (!view) return fail('polls.error.not_found');
    if (view.resultsPolicy !== 'show') return fail('polls.error.results_hidden');
    if (!this.network.isOnline()) {
      this.connectionLost.set(true);
      return fail('polls.needs_connection');
    }
    const generation = this.generation;
    this.setBusy(`results:${pollId}`, true);
    try {
      const res = await this.injector.get(POLLS_REPOSITORY).results(pollId);
      if (generation !== this.generation) return res;
      if (res.ok) {
        this.connectionLost.set(false);
        this.resultErrors.update(({ [pollId]: _gone, ...rest }) => rest);
        this.totalsByPoll.update((t) => ({ ...t, [pollId]: res.value }));
        return res;
      }
      if (res.labelKey === 'polls.needs_connection') this.connectionLost.set(true);
      else {
        // The poll changed under us (hidden again, ended or removed): drop what was shown and read the polls again.
        this.totalsByPoll.update(({ [pollId]: _gone, ...rest }) => rest);
        void this.refresh();
      }
      return fail(res.labelKey);
    } finally {
      this.setBusy(`results:${pollId}`, false);
    }
  }

  private async sendVote(pollId: string, optionId: string): Promise<Result<PollVote>> {
    const id = this.eventId;
    const fail = (labelKey: LabelKey): Result<never> => {
      this.errors.update((e) => ({ ...e, [pollId]: labelKey }));
      return { ok: false, labelKey };
    };
    if (!id) return fail('polls.error.not_found');
    this.errors.update(({ [pollId]: _gone, ...rest }) => rest);
    if (!this.network.isOnline()) {
      this.connectionLost.set(true);
      return fail('polls.needs_connection');
    }
    const generation = this.generation;
    this.setBusy(pollId, true);
    const res = await this.injector.get(POLLS_REPOSITORY).vote(pollId, optionId);
    if (generation !== this.generation) return res;
    if (res.ok) {
      this.connectionLost.set(false);
      this.acked.update((a) => ({ ...a, [pollId]: res.value }));
      await this.reads.recordPollVote(id, res.value);
      return res;
    }
    if (res.labelKey === 'polls.needs_connection') this.connectionLost.set(true);
    else if (res.labelKey !== 'polls.error.already_voted' && res.labelKey !== 'polls.error.not_counted') void this.refresh(); // the poll changed: read it again
    return fail(res.labelKey);
  }

  /** The person's vote in a poll: a vote the server accepted in this visit if it is at least as new as the stored one. */
  private voteOf(pollId: string): PollVote | null {
    const stored = this.result()?.data.votes.find((v) => v.pollId === pollId) ?? null;
    const acked = this.acked()[pollId];
    return acked && (!stored || acked.updatedAt >= stored.updatedAt) ? acked : stored;
  }

  private setBusy(key: string, value: boolean): void {
    this.busy.update(({ [key]: _gone, ...rest }) => (value ? { ...rest, [key]: true } : rest));
  }

  /** Takes a new result and, if a refresh that began before an accepted vote landed after it, writes that vote to the cache again. */
  private land(next: PollsResult): void {
    this.result.set(next);
    this.now.set(Date.now());
    const id = this.eventId;
    if (!id) return;
    for (const acked of Object.values(this.acked())) {
      const stored = next.data.votes.find((v) => v.pollId === acked.pollId);
      if (!stored || stored.updatedAt < acked.updatedAt) void this.reads.recordPollVote(id, acked);
    }
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.eventId = id;
    const generation = ++this.generation;
    this.result.set(null); // nothing of the previous event stays
    this.acked.set({});
    this.errors.set({});
    this.totalsByPoll.set({});
    this.resultErrors.set({});
    this.busy.set({});
    this.sending.clear();
    this.connectionLost.set(false);
    if (!id) return;
    const live = await this.reads.polls(id);
    if (generation !== this.generation) return;
    this.land(live.get());
    this.unsubscribe = live.subscribe((value) => {
      if (generation === this.generation) this.land(value);
    });
  }
}
