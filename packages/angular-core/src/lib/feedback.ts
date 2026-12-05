import { Injectable, InjectionToken, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { FeedbackInput, FeedbackRepository, SessionFeedback } from '@symposi/data-access';
import { validateFeedback, type LabelKey } from '@symposi/domain';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, type CachedReads } from './cached-reads';
import { NETWORK } from './network';
import { FEEDBACK_REPOSITORY } from './symposi';

/** Feedback the person has sent that the server may not have yet. */
export type PendingFeedback = { sessionId: string; rating: number; comment: string | null; submittedAt: string };

/**
 * How feedback reaches the server. The attendee app supplies an implementation backed by the offline outbox
 * (stored first, sent in order, replayed on reconnect, merged to the last edit per session). The default sends
 * straight away when online and queues nothing, so nothing else depends on the outbox.
 */
export interface FeedbackWrites {
  /** Records the feedback. Resolves once it is stored (or, by default, sent); it never waits for a queue to drain. */
  submit(input: FeedbackInput): Promise<void>;
  /** The feedback still waiting to be sent for an event, oldest first. */
  pending(eventId: string): Promise<PendingFeedback[]>;
  /** Calls back when the queue changes; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Calls back when the server refused a queued submission for good (it was dropped). */
  onRefused(listener: (eventId: string, sessionId: string) => void): () => void;
}

export const FEEDBACK_WRITES = new InjectionToken<FeedbackWrites>('FEEDBACK_WRITES', {
  providedIn: 'root',
  factory: (): FeedbackWrites => {
    const injector = inject(Injector);
    const network = inject(NETWORK);
    const refused = new Set<(eventId: string, sessionId: string) => void>();
    const repo = () => injector.get(FEEDBACK_REPOSITORY) as Pick<FeedbackRepository, 'submit'>;
    return {
      async submit(input) {
        if (!network.isOnline()) return;
        const r = await repo().submit(input);
        if (!r.ok && r.labelKey === 'feedback.error.not_sent') refused.forEach((l) => l(input.eventId, input.sessionId));
      },
      pending: async () => [],
      subscribe: () => () => undefined,
      onRefused: (l) => (refused.add(l), () => refused.delete(l)),
    };
  },
});

/** What the screen shows as the person's own feedback on a session: the stored row with a waiting submission applied on top. */
export type OwnFeedback = { rating: number; comment: string | null; submittedAt: string; pending: boolean };

/**
 * The open event's own feedback for the attendee screens: the stored rows with the submissions still waiting to be
 * sent applied on top, so a submission shows at once, online or offline, and survives a refresh that lands first.
 * It follows the open event by itself and empties when another event (or none) is open. Submitting never waits for
 * the network. A submission the server refuses for good is dropped and reported through `error`.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackStore {
  private readonly reads: CachedReads = inject(CACHED_READS);
  private readonly writes = inject(FEEDBACK_WRITES);
  private readonly active = inject(ActiveEventStore);

  private readonly stored = signal<SessionFeedback[]>([]);
  private readonly queued = signal<PendingFeedback[]>([]);
  private readonly errors = signal<Record<string, LabelKey>>({});
  private eventId: string | null = null;
  private unsubscribe: (() => void)[] = [];
  private generation = 0;

  /** The person's feedback by session id: what is stored, then each waiting submission (the last per session wins). */
  readonly bySession = computed(() => {
    const map = new Map<string, OwnFeedback>();
    for (const f of this.stored()) map.set(f.sessionId, { rating: f.rating, comment: f.comment, submittedAt: f.submittedAt, pending: false });
    for (const p of this.queued()) map.set(p.sessionId, { rating: p.rating, comment: p.comment, submittedAt: p.submittedAt, pending: true });
    return map;
  });

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector });
  }

  /** The person's feedback on a session, or null. */
  own(sessionId: string): OwnFeedback | null {
    return this.bySession().get(sessionId) ?? null;
  }

  /** True while the person's last submission for this session has not reached the server. */
  isPending(sessionId: string): boolean {
    return this.queued().some((p) => p.sessionId === sessionId);
  }

  /** The label key of the last submission the server refused for this session, until the next submission. */
  error(sessionId: string): LabelKey | null {
    return this.errors()[sessionId] ?? null;
  }

  /**
   * Sends the person's rating and comment. Bad input is refused with a label key and nothing is queued. Otherwise the
   * feedback shows at once and is queued to be sent when it can be.
   */
  async submit(sessionId: string, input: { rating: number | null; comment?: string | null }): Promise<{ ok: true } | { ok: false; labelKey: LabelKey }> {
    const event = this.active.event();
    if (!event) return { ok: false, labelKey: 'content.error.generic' };
    const comment = input.comment && /\S/.test(input.comment) ? input.comment.trim() : null;
    const problem = validateFeedback({ rating: input.rating, comment });
    if (!problem.ok) {
      return { ok: false, labelKey: problem.field === 'rating' ? 'feedback.error.rating_required' : 'feedback.error.comment_too_long' };
    }
    const submittedAt = new Date().toISOString();
    const rating = input.rating as number;
    this.errors.update(({ [sessionId]: _gone, ...rest }) => rest);
    // Show it before anything is awaited, so the tap never feels slow.
    this.queued.update((q) => [...q.filter((p) => p.sessionId !== sessionId), { sessionId, rating, comment, submittedAt }]);
    await this.writes.submit({ organisationId: event.organisationId, eventId: event.id, sessionId, rating, comment, submittedAt });
    await this.loadQueued(this.eventId, this.generation);
    return { ok: true };
  }

  private async loadQueued(id: string | null, generation: number): Promise<void> {
    if (!id) return;
    const queued = await this.writes.pending(id);
    if (generation === this.generation) this.queued.set(queued);
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this.eventId = id;
    const generation = ++this.generation;
    this.stored.set([]); // nothing of the previous event stays
    this.queued.set([]);
    this.errors.set({});
    if (!id) return;
    const live = await this.reads.feedback(id);
    if (generation !== this.generation) return;
    this.stored.set(live.get().data);
    this.unsubscribe.push(live.subscribe((v) => { if (generation === this.generation) this.stored.set(v.data); }));
    this.unsubscribe.push(this.writes.subscribe(() => void this.loadQueued(id, generation)));
    this.unsubscribe.push(this.writes.onRefused((eventId, sessionId) => {
      if (generation !== this.generation || eventId !== id) return;
      this.errors.update((e) => ({ ...e, [sessionId]: 'feedback.error.not_sent' }));
      void this.loadQueued(id, generation);
    }));
    await this.loadQueued(id, generation);
  }
}
