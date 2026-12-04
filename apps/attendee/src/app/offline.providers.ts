import { EnvironmentProviders, Injector, InjectionToken, inject, makeEnvironmentProviders } from '@angular/core';
import { CACHED_READS, CACHE_LIFECYCLE, CONTENT_REPOSITORY, EVENTS_REPOSITORY, LABELS_REPOSITORY, NETWORK, SCHEDULE_REPOSITORY, SessionStore, combineContent, combineSchedule, mergeContent, mergeSchedule, type Network, type CachedReads, type EventsBySlug } from '@symposi/angular-core';
import type { EventSummary, FaqEntry, FaqGroup, InfoPage, Room, Session, SessionSpeaker, SessionType, Speaker, Track, Venue } from '@symposi/data-access';
import type { EventStatus } from '@symposi/domain';
import type { LabelRow } from '@symposi/labels';
import type { CachedReader, CacheStore, Clock, FetchResult } from '@symposi/offline';

/** Label overrides have no id of their own: the key is unique within an event. */
type StoredLabel = LabelRow & { id: string };

/**
 * The attendee app's local cache: the Dexie-backed reader behind the shared `CACHED_READS`
 * and `CACHE_LIFECYCLE` tokens. Manage never provides this, so it gets no Dexie and always asks the server.
 *
 * The reader is handed fetchers built from the repositories (RLS still decides every network read);
 * it asks the server only when a table is stale, the device is online and the session has not expired.
 *
 * `@symposi/offline` (Dexie) is loaded with a dynamic import the first time the cache is used, so it is
 * a separate chunk and stays out of the initial bundle; the service worker prefetches it for offline use.
 */
export function provideOffline(options: { store?: CacheStore; clock?: Clock } = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: READER, useFactory: () => lazyReader(inject(Injector), inject(NETWORK), options) },
    {
      provide: CACHE_LIFECYCLE,
      useFactory: () => {
        const reader = inject(READER);
        let persisted = false;
        return {
          bindUser: async (userId: string) => {
            await (await reader()).bindUser(userId);
            // Best effort: asks the browser not to evict the cache under storage pressure.
            if (!persisted) {
              persisted = true;
              void navigator.storage?.persist?.().catch(() => undefined);
            }
          },
          clear: async () => (await reader()).clearAll(),
        };
      },
    },
    { provide: CACHED_READS, useFactory: (): CachedReads => cachedReads(inject(Injector), inject(READER)) },
  ]);
}

type ReaderLoader = () => Promise<CachedReader>;
const READER = new InjectionToken<ReaderLoader>('OFFLINE_READER');

/** Creates the reader on first use (loading `@symposi/offline`), and starts refreshing stale tables on foreground and reconnect. */
function lazyReader(injector: Injector, network: Network, options: { store?: CacheStore; clock?: Clock }): ReaderLoader {
  let loading: Promise<CachedReader> | null = null;
  return () =>
    (loading ??= import('@symposi/offline').then(({ CacheDb, CachedReader, DexieStore, RefreshCoordinator, ResilientStore }) => {
      const reader = new CachedReader({
        clock: options.clock,
        store: options.store ?? new ResilientStore(new DexieStore(new CacheDb())),
        // Looked up when used: SessionStore itself depends on the cache lifecycle above.
        canFetch: () => network.isOnline() && !injector.get(SessionStore).expired(),
      });
      new RefreshCoordinator(reader, {
        onForeground: (cb) => {
          const handler = () => document.visibilityState === 'visible' && cb();
          document.addEventListener('visibilitychange', handler);
          return () => document.removeEventListener('visibilitychange', handler);
        },
        onOnline: (cb) => network.onOnline(cb),
      }).start();
      return reader;
    }));
}

function cachedReads(injector: Injector, loadReader: ReaderLoader): CachedReads {
  const events = () => injector.get(EVENTS_REPOSITORY);
  const labels = () => injector.get(LABELS_REPOSITORY);
  const content = () => injector.get(CONTENT_REPOSITORY);
  const schedule = () => injector.get(SCHEDULE_REPOSITORY);
  const network = injector.get(NETWORK);
  const session = () => injector.get(SessionStore);
  const userId = () => session().userId() ?? '';

  const eventFetcher = (statuses?: readonly EventStatus[]) => (): Promise<FetchResult<EventSummary>> => events().listMine(statuses ? { statuses } : undefined);

  const myEvents: CachedReads['myEvents'] = async (statuses) => (await loadReader()).read<EventSummary>('myEvents', userId(), eventFetcher(statuses));

  // The four content tables: one fetcher each, read and refreshed together for one event.
  const contentFetchers = (id: string) => ({
    faqGroups: () => content().listFaqGroups(id),
    faqEntries: () => content().listFaqEntries(id),
    venues: () => content().listVenues(id),
    infoPages: () => content().listInfoPages(id),
  });

  // The six schedule tables, read and refreshed together for one event.
  const scheduleFetchers = (id: string) => ({
    tracks: () => schedule().listTracks(id),
    rooms: () => schedule().listRooms(id),
    sessionTypes: () => schedule().listSessionTypes(id),
    speakers: () => schedule().listSpeakers(id),
    sessions: () => schedule().listSessions(id),
    sessionSpeakers: () => schedule().listSessionSpeakers(id),
  });

  return {
    async schedule(eventId) {
      const reader = await loadReader();
      const f = scheduleFetchers(eventId);
      const [tracks, rooms, sessionTypes, speakers, sessions, sessionSpeakers] = await Promise.all([
        reader.read<Track>('tracks', eventId, f.tracks),
        reader.read<Room>('rooms', eventId, f.rooms),
        reader.read<SessionType>('sessionTypes', eventId, f.sessionTypes),
        reader.read<Speaker>('speakers', eventId, f.speakers),
        reader.read<Session>('sessions', eventId, f.sessions),
        reader.read<SessionSpeaker>('sessionSpeakers', eventId, f.sessionSpeakers),
      ]);
      return combineSchedule({ tracks, rooms, sessionTypes, speakers, sessions, sessionSpeakers });
    },

    async refreshSchedule(eventId) {
      const reader = await loadReader();
      const f = scheduleFetchers(eventId);
      const [tracks, rooms, sessionTypes, speakers, sessions, sessionSpeakers] = await Promise.all([
        reader.refresh<Track>('tracks', eventId, f.tracks),
        reader.refresh<Room>('rooms', eventId, f.rooms),
        reader.refresh<SessionType>('sessionTypes', eventId, f.sessionTypes),
        reader.refresh<Speaker>('speakers', eventId, f.speakers),
        reader.refresh<Session>('sessions', eventId, f.sessions),
        reader.refresh<SessionSpeaker>('sessionSpeakers', eventId, f.sessionSpeakers),
      ]);
      return mergeSchedule({ tracks, rooms, sessionTypes, speakers, sessions, sessionSpeakers });
    },

    async eventContent(eventId) {
      const reader = await loadReader();
      const f = contentFetchers(eventId);
      const [faqGroups, faqEntries, venues, infoPages] = await Promise.all([
        reader.read<FaqGroup>('faqGroups', eventId, f.faqGroups),
        reader.read<FaqEntry>('faqEntries', eventId, f.faqEntries),
        reader.read<Venue>('venues', eventId, f.venues),
        reader.read<InfoPage>('infoPages', eventId, f.infoPages),
      ]);
      return combineContent({ faqGroups, faqEntries, venues, infoPages });
    },

    async refreshEventContent(eventId) {
      const reader = await loadReader();
      const f = contentFetchers(eventId);
      const [faqGroups, faqEntries, venues, infoPages] = await Promise.all([
        reader.refresh<FaqGroup>('faqGroups', eventId, f.faqGroups),
        reader.refresh<FaqEntry>('faqEntries', eventId, f.faqEntries),
        reader.refresh<Venue>('venues', eventId, f.venues),
        reader.refresh<InfoPage>('infoPages', eventId, f.infoPages),
      ]);
      return mergeContent({ faqGroups, faqEntries, venues, infoPages });
    },

    myEvents,
    refreshMyEvents: async (statuses) => (await loadReader()).refresh<EventSummary>('myEvents', userId(), eventFetcher(statuses)),

    async eventsBySlug(slug, statuses): Promise<EventsBySlug> {
      const find = (rows: EventSummary[]) => rows.filter((e) => e.slug === slug);
      let live = await myEvents(statuses);
      let r = live.get();
      if (r.lastRefreshedAt === null && r.refreshing) r = await live.done();
      // The stored list does not know this address: it may be new. Ask the server once, if we can.
      if (find(r.data).length === 0 && network.isOnline()) {
        live = await (await loadReader()).read<EventSummary>('myEvents', userId(), eventFetcher(statuses), { mode: 'network-first' });
        r = await live.done();
      }
      if (r.lastRefreshedAt === null) return r.offline || !network.isOnline() ? { state: 'offline' } : { state: 'error' };
      return { state: 'ok', events: find(r.data) };
    },

    async eventLabels(eventId): Promise<LabelRow[]> {
      const fetcher = async (): Promise<FetchResult<StoredLabel>> => {
        const r = await labels().listOverrides(eventId);
        return r.ok ? { ok: true, value: r.value.map((l) => ({ ...l, id: l.key })) } : r;
      };
      const live = await (await loadReader()).read<StoredLabel>('labels', eventId, fetcher);
      let r = live.get();
      if (r.lastRefreshedAt === null && r.refreshing) r = await live.done();
      return r.data.map(({ eventId: e, key, value }) => ({ eventId: e, key, value }));
    },
  };
}
