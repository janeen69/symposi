import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { EventContent } from '@symposi/data-access';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, EMPTY_CONTENT, type ContentResult, type LiveContent } from './cached-reads';
import { buildFaqTree, sortContent } from '@symposi/content';

/** What a content screen should show right now. */
export type ContentState = 'loading' | 'ready' | 'offline' | 'error';

/**
 * The open event's content (FAQ, venues, information pages) for the screens: the stored rows at
 * once, the fresh ones when the refresh lands, plus everything a screen needs to say what is going on.
 * It follows the open event by itself and empties as soon as another event (or none) is open, so
 * nothing of one event can show in another.
 */
@Injectable({ providedIn: 'root' })
export class EventContentStore {
  private readonly reads = inject(CACHED_READS);
  private readonly active = inject(ActiveEventStore);

  private readonly result = signal<ContentResult | null>(null);
  private eventId: string | null = null;
  private unsubscribe: (() => void) | null = null;
  /** Ignores answers for an event that is no longer open. */
  private generation = 0;

  readonly content = computed<EventContent>(() => this.result()?.data ?? EMPTY_CONTENT);
  readonly refreshing = computed(() => this.result()?.refreshing ?? false);
  readonly lastRefreshedAt = computed(() => this.result()?.lastRefreshedAt ?? null);
  readonly nextRefreshAllowedAt = computed(() => this.result()?.nextRefreshAllowedAt ?? null);
  /** The last refresh failed but stored content is shown. */
  readonly failed = computed(() => !!this.result()?.error && this.lastRefreshedAt() !== null);
  /** Stored content is shown but the device cannot refresh it. */
  readonly stale = computed(() => !!this.result()?.offline && this.lastRefreshedAt() !== null);
  readonly state = computed<ContentState>(() => {
    const r = this.result();
    if (!r) return 'loading';
    if (r.lastRefreshedAt !== null) return 'ready';
    if (r.refreshing) return 'loading';
    if (r.offline) return 'offline';
    return r.error ? 'error' : 'loading';
  });

  /** Published groups that have at least one published entry, with their entries, in reading order. */
  readonly faq = computed(() => {
    const { faqGroups, faqEntries } = this.content();
    return buildFaqTree(faqGroups.filter((g) => g.isPublished), faqEntries.filter((e) => e.isPublished)).filter((g) => g.entries.length > 0);
  });
  readonly venues = computed(() => sortContent(this.content().venues.filter((v) => v.isPublished)));
  readonly pages = computed(() => sortContent(this.content().infoPages.filter((p) => p.isPublished)));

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
    const next = await this.reads.refreshEventContent(id);
    if (generation === this.generation) this.result.set(next);
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.eventId = id;
    const generation = ++this.generation;
    this.result.set(null); // nothing of the previous event stays
    if (!id) return;
    const live: LiveContent = await this.reads.eventContent(id);
    if (generation !== this.generation) return;
    this.result.set(live.get());
    this.unsubscribe = live.subscribe((value) => {
      if (generation === this.generation) this.result.set(value);
    });
  }
}
