import { InjectionToken, Injector, inject } from '@angular/core';
import type { EventSummary, EventsRepository } from '@symposi/data-access';
import type { CachedResult, EventStatus, Live } from '@symposi/domain';
import type { LabelRow } from '@symposi/labels';
import { NETWORK } from './network';
import { EVENTS_REPOSITORY, LABELS_REPOSITORY } from './symposi';

/** What a lookup by address found: the events, or why there is nothing to show. */
export type EventsBySlug = { state: 'ok'; events: EventSummary[] } | { state: 'offline' } | { state: 'error' };

/**
 * How the shells read events and labels. The attendee app provides a cache-backed implementation
 * (apps/attendee, built on packages/offline); everywhere else the default below asks the
 * repositories each time, so manage stays online-only and this package never imports Dexie.
 */
export interface CachedReads {
  /** The person's events. The result changes when a refresh lands; `refreshing` says one is under way. */
  myEvents(statuses?: readonly EventStatus[]): Promise<Live<EventSummary>>;
  /** The refresh button: refused (no request) inside the table's minimum interval. */
  refreshMyEvents(statuses?: readonly EventStatus[]): Promise<CachedResult<EventSummary>>;
  /** The events behind an address. An address the cache does not know is asked of the server once, when online. */
  eventsBySlug(slug: string, statuses?: readonly EventStatus[]): Promise<EventsBySlug>;
  /** The event's label overrides: the best available, empty when there are none or they cannot be read. */
  eventLabels(eventId: string): Promise<LabelRow[]>;
}

/** Whose cached data it is. Called when a person signs in and out; the default does nothing. */
export interface CacheLifecycle {
  bindUser(userId: string): Promise<void>;
  clear(): Promise<void>;
}

/** A result that never changes: what the default reads return, since nothing is cached. */
export function staticLive<T>(result: CachedResult<T>): Live<T> {
  return { get: () => result, subscribe: () => () => undefined, done: () => Promise.resolve(result) };
}

/** Network only, exactly as before the cache existed. */
export const CACHED_READS = new InjectionToken<CachedReads>('CACHED_READS', {
  providedIn: 'root',
  factory: (): CachedReads => {
    // Looked up when first used, so a screen that never reads labels does not need that repository.
    const injector = inject(Injector);
    const events = { listMine: (...a: Parameters<EventsRepository['listMine']>) => injector.get(EVENTS_REPOSITORY).listMine(...a), findBySlug: (...a: Parameters<EventsRepository['findBySlug']>) => injector.get(EVENTS_REPOSITORY).findBySlug(...a) };
    const labels = { listOverrides: (id: string) => injector.get(LABELS_REPOSITORY).listOverrides(id) };
    const network = inject(NETWORK);
    const result = async (statuses?: readonly EventStatus[]): Promise<CachedResult<EventSummary>> => {
      // Offline (or an expired token with no network): no request, and nothing to show.
      if (!network.isOnline()) return { data: [], refreshing: false, lastRefreshedAt: null, error: null, offline: true, nextRefreshAllowedAt: null };
      const r = await events.listMine(statuses ? { statuses } : undefined);
      return {
        data: r.ok ? r.value : [],
        refreshing: false,
        lastRefreshedAt: r.ok ? Date.now() : null,
        error: r.ok ? null : r.labelKey,
        offline: !r.ok && !network.isOnline(),
        nextRefreshAllowedAt: null,
      };
    };
    return {
      myEvents: async (statuses) => staticLive(await result(statuses)),
      refreshMyEvents: (statuses) => result(statuses),
      eventsBySlug: async (slug, statuses) => {
        if (!network.isOnline()) return { state: 'offline' };
        const r = await events.findBySlug(slug, statuses ? { statuses } : undefined);
        return r.ok ? { state: 'ok', events: r.value } : { state: 'error' };
      },
      eventLabels: async (eventId) => {
        if (!network.isOnline()) return [];
        const r = await labels.listOverrides(eventId);
        return r.ok ? r.value : [];
      },
    };
  },
});

export const CACHE_LIFECYCLE = new InjectionToken<CacheLifecycle>('CACHE_LIFECYCLE', {
  providedIn: 'root',
  factory: () => ({ bindUser: async () => undefined, clear: async () => undefined }),
});
