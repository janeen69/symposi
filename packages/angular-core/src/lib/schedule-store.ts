import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Schedule } from '@symposi/data-access';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, EMPTY_SCHEDULE, type LiveSchedule, type ScheduleResult } from './cached-reads';
import type { ContentState } from './event-content';

/**
 * The open event's published schedule for the attendee screens: the stored rows at once, the fresh
 * ones when the refresh lands. Follows the open event by itself and empties as soon as another event
 * (or none) is open; answers for an event that is no longer open are ignored.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleStore {
  private readonly reads = inject(CACHED_READS);
  private readonly active = inject(ActiveEventStore);

  private readonly result = signal<ScheduleResult | null>(null);
  private eventId: string | null = null;
  private unsubscribe: (() => void) | null = null;
  private generation = 0;

  readonly schedule = computed<Schedule>(() => this.result()?.data ?? EMPTY_SCHEDULE);
  readonly refreshing = computed(() => this.result()?.refreshing ?? false);
  readonly lastRefreshedAt = computed(() => this.result()?.lastRefreshedAt ?? null);
  readonly nextRefreshAllowedAt = computed(() => this.result()?.nextRefreshAllowedAt ?? null);
  /** The last refresh failed but stored rows are shown. */
  readonly failed = computed(() => !!this.result()?.error && this.lastRefreshedAt() !== null);
  /** Stored rows are shown but the device cannot refresh them. */
  readonly stale = computed(() => !!this.result()?.offline && this.lastRefreshedAt() !== null);
  readonly state = computed<ContentState>(() => {
    const r = this.result();
    if (!r) return 'loading';
    if (r.lastRefreshedAt !== null) return 'ready';
    if (r.refreshing) return 'loading';
    if (r.offline) return 'offline';
    return r.error ? 'error' : 'loading';
  });

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector });
  }

  /** The refresh button. Refused, with no request, inside the tables' minimum interval. */
  async refresh(): Promise<void> {
    const id = this.eventId;
    if (!id) return;
    const generation = this.generation;
    this.result.update((r) => (r ? { ...r, refreshing: true } : r));
    const next = await this.reads.refreshSchedule(id);
    if (generation === this.generation) this.result.set(next);
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.eventId = id;
    const generation = ++this.generation;
    this.result.set(null);
    if (!id) return;
    const live: LiveSchedule = await this.reads.schedule(id);
    if (generation !== this.generation) return;
    this.result.set(live.get());
    this.unsubscribe = live.subscribe((value) => {
      if (generation === this.generation) this.result.set(value);
    });
  }
}
