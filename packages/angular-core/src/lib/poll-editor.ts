import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Poll, PollInput, PollOption, PollTotal, Result } from '@symposi/data-access';
import { comparePollsByOpening, type LabelKey, type PollStatus } from '@symposi/domain';
import { ActiveEventStore } from './active-event';
import type { EditorState } from './content-editor';
import { NETWORK } from './network';
import { POLLS_REPOSITORY } from './symposi';

/**
 * The open event's polls for the organiser screens: every poll in every state with its answers, the totals of one poll
 * at a time, and the writes that change them. Online-only like `ScheduleEditorStore`: one write at a time, no request
 * offline, rows read again after each success, everything reset when another event opens.
 */
@Injectable({ providedIn: 'root' })
export class PollEditorStore {
  private readonly repo = inject(POLLS_REPOSITORY);
  private readonly active = inject(ActiveEventStore);
  private readonly network = inject(NETWORK);

  private readonly rows = signal<Poll[]>([]);
  private readonly optionRows = signal<PollOption[]>([]);
  private readonly totalRows = signal<Record<string, PollTotal[]>>({});
  private eventId: string | null = null;
  private generation = 0;
  private inFlight: Promise<Result<unknown>> | null = null;

  readonly state = signal<EditorState>('loading');
  readonly busy = signal(false);
  readonly error = signal<LabelKey | null>(null);

  /** In the order they open (unknown last), then by creation. */
  readonly polls = computed<Poll[]>(() => [...this.rows()].sort(comparePollsByOpening));

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector });
  }

  /** The polls in one state, or all of them. */
  inState(status: PollStatus | 'all'): Poll[] {
    return status === 'all' ? this.polls() : this.polls().filter((p) => p.status === status);
  }

  poll(id: string): Poll | null {
    return this.rows().find((p) => p.id === id) ?? null;
  }

  /** The answers of a poll in the organiser's order. */
  optionsOf(pollId: string): PollOption[] {
    return this.optionRows().filter((o) => o.pollId === pollId).sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  }

  /** The totals last read for a poll (organisers always may). */
  totalsOf(pollId: string): PollTotal[] | null {
    return this.totalRows()[pollId] ?? null;
  }

  async reload(): Promise<void> {
    const id = this.eventId;
    if (!id) return;
    const generation = this.generation;
    if (!this.network.isOnline()) {
      this.state.set('offline');
      return;
    }
    const [polls, options] = await Promise.all([this.repo.list(id), this.repo.listOptions(id)]);
    if (generation !== this.generation) return;
    if (polls.ok && options.ok) {
      this.rows.set(polls.value);
      this.optionRows.set(options.value);
      this.state.set('ready');
    } else {
      this.error.set(!polls.ok ? polls.labelKey : (options as { labelKey: LabelKey }).labelKey);
      if (this.state() !== 'ready') this.state.set('error');
    }
  }

  /** Reads one poll's totals (organisers always may). */
  async loadTotals(pollId: string): Promise<Result<PollTotal[]>> {
    if (!this.network.isOnline()) return { ok: false, labelKey: 'polls.needs_connection' };
    const generation = this.generation;
    const res = await this.repo.results(pollId);
    if (generation === this.generation && res.ok) this.totalRows.update((t) => ({ ...t, [pollId]: res.value }));
    return res;
  }

  // ------------------------------------------------------------------------- writes

  create(input: PollInput, options: readonly string[]) { return this.write((s) => this.repo.create(s, input, options)); }
  update(pollId: string, input: PollInput) { return this.write(() => this.repo.update(pollId, input)); }
  setStatus(pollId: string, status: PollStatus) { return this.write(() => this.repo.setStatus(pollId, status)); }
  setOptions(poll: Poll, labels: readonly string[]) { return this.write(() => this.repo.setOptions(poll, labels)); }
  renameOption(optionId: string, label: string) { return this.write(() => this.repo.renameOption(optionId, label)); }
  remove(pollId: string) { return this.write(() => this.repo.remove(pollId)); }

  /**
   * Reopens an ended poll. When its closing time has passed the caller gives a new one (or null to clear it), and it is
   * saved first, so the poll is never published again while still closed by its own end time.
   */
  async reopen(poll: Poll, endAt: string | null | undefined): Promise<Result<Poll>> {
    if (endAt !== undefined) {
      const saved = await this.update(poll.id, {
        question: poll.question, sessionId: poll.sessionId, startAt: poll.startAt, endAt,
        allowVoteChange: poll.allowVoteChange, resultsVisibility: poll.resultsVisibility,
      });
      if (!saved.ok) return saved;
    }
    return this.setStatus(poll.id, 'published');
  }

  private write<T>(op: (scope: { organisationId: string; eventId: string }) => Promise<Result<T>>): Promise<Result<T>> {
    if (this.inFlight) return this.inFlight as Promise<Result<T>>;
    const event = this.active.event();
    if (!event) return Promise.resolve({ ok: false, labelKey: 'content.error.generic' });
    if (!this.network.isOnline()) {
      this.error.set('polls.needs_connection');
      return Promise.resolve({ ok: false, labelKey: 'polls.needs_connection' });
    }
    const generation = this.generation;
    this.error.set(null);
    this.busy.set(true);
    const run = (async (): Promise<Result<T>> => {
      try {
        const res = await op({ organisationId: event.organisationId, eventId: event.id });
        if (generation !== this.generation) return res;
        if (res.ok) await this.reload();
        else this.error.set(res.labelKey);
        return res;
      } finally {
        this.busy.set(false);
        this.inFlight = null;
      }
    })();
    this.inFlight = run;
    return run;
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    this.eventId = id;
    this.generation++;
    this.rows.set([]);
    this.optionRows.set([]);
    this.totalRows.set({});
    this.error.set(null);
    this.busy.set(false);
    this.inFlight = null;
    this.state.set('loading');
    if (id) await this.reload();
  }
}
