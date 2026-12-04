import { Injectable, InjectionToken, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Bookmark, BookmarksRepository } from '@symposi/data-access';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, type CachedReads } from './cached-reads';
import { NETWORK } from './network';
import { BOOKMARKS_REPOSITORY } from './symposi';

/** A change the person has made that the server may not have yet. */
export type PendingBookmark = { sessionId: string; bookmarked: boolean };

/**
 * How bookmark changes reach the server. The attendee app supplies an implementation backed by the offline
 * outbox (stored first, sent in order, replayed on reconnect). The default sends straight away when online
 * and queues nothing, so nothing else depends on the outbox.
 */
export interface BookmarkWrites {
  /** Records the change. Resolves once it is stored (or, by default, sent); it never waits for a queue to drain. */
  set(scope: { organisationId: string; eventId: string }, sessionId: string, bookmarked: boolean): Promise<void>;
  /** The changes still waiting to be sent for an event, oldest first. */
  pending(eventId: string): Promise<PendingBookmark[]>;
  /** Calls back when the queue changes; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export const BOOKMARK_WRITES = new InjectionToken<BookmarkWrites>('BOOKMARK_WRITES', {
  providedIn: 'root',
  factory: (): BookmarkWrites => {
    const injector = inject(Injector);
    const network = inject(NETWORK);
    const repo = () => injector.get(BOOKMARKS_REPOSITORY) as Pick<BookmarksRepository, 'add' | 'remove'>;
    return {
      async set(scope, sessionId, bookmarked) {
        if (!network.isOnline()) return;
        await (bookmarked ? repo().add(scope, sessionId) : repo().remove(sessionId));
      },
      pending: async () => [],
      subscribe: () => () => undefined,
    };
  },
});

/**
 * The open event's bookmarks for the attendee screens: the stored rows with the changes still waiting to be sent
 * applied on top, so a toggle shows at once, online or offline, and survives a refresh that lands first. It follows
 * the open event by itself and empties when another event (or none) is open. A toggle never waits for the network.
 */
@Injectable({ providedIn: 'root' })
export class BookmarkStore {
  private readonly reads: CachedReads = inject(CACHED_READS);
  private readonly writes = inject(BOOKMARK_WRITES);
  private readonly active = inject(ActiveEventStore);

  private readonly stored = signal<Bookmark[]>([]);
  private readonly queued = signal<PendingBookmark[]>([]);
  private eventId: string | null = null;
  private unsubscribe: (() => void)[] = [];
  private generation = 0;

  /** Session ids bookmarked now: what is stored, then each waiting change in order. */
  readonly ids = computed(() => {
    const set = new Set(this.stored().map((b) => b.sessionId));
    for (const p of this.queued()) {
      if (p.bookmarked) set.add(p.sessionId);
      else set.delete(p.sessionId);
    }
    return set;
  });

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector });
  }

  isBookmarked(sessionId: string): boolean {
    return this.ids().has(sessionId);
  }

  /** True while the person's last change to this session has not reached the server. */
  isPending(sessionId: string): boolean {
    return this.queued().some((p) => p.sessionId === sessionId);
  }

  /** Flips the bookmark. The new state shows at once; the write is queued and sent when it can be. */
  async toggle(sessionId: string): Promise<void> {
    const event = this.active.event();
    if (!event) return;
    const bookmarked = !this.isBookmarked(sessionId);
    // Show it before anything is awaited, so the tap never feels slow.
    this.queued.update((q) => [...q.filter((p) => p.sessionId !== sessionId), { sessionId, bookmarked }]);
    await this.writes.set({ organisationId: event.organisationId, eventId: event.id }, sessionId, bookmarked);
    await this.loadQueued(this.eventId, this.generation);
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
    if (!id) return;
    const live = await this.reads.bookmarks(id);
    if (generation !== this.generation) return;
    this.stored.set(live.get().data);
    this.unsubscribe.push(live.subscribe((v) => { if (generation === this.generation) this.stored.set(v.data); }));
    this.unsubscribe.push(this.writes.subscribe(() => void this.loadQueued(id, generation)));
    await this.loadQueued(id, generation);
  }
}
