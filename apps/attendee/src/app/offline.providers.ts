import { EnvironmentProviders, Injector, InjectionToken, inject, makeEnvironmentProviders } from '@angular/core';
import { BOOKMARKS_REPOSITORY, BOOKMARK_WRITES, CACHED_READS, CACHE_LIFECYCLE, CONTENT_REPOSITORY, EVENTS_REPOSITORY, FEEDBACK_REPOSITORY, FEEDBACK_WRITES, LABELS_REPOSITORY, NETWORK, POLLS_REPOSITORY, SCHEDULE_REPOSITORY, SessionStore, combineContent, combinePolls, combineSchedule, mergeContent, mergePolls, mergeSchedule, type BookmarkWrites, type FeedbackWrites, type PendingFeedback, type Network, type CachedReads, type EventsBySlug } from '@symposi/angular-core';
import type { Bookmark, BookmarksRepository, EventSummary, FaqEntry, FaqGroup, FeedbackInput, FeedbackRepository, InfoPage, Poll, PollOption, PollVote, Room, Session, SessionFeedback, SessionSpeaker, SessionType, Speaker, Track, Venue } from '@symposi/data-access';
import type { EventStatus } from '@symposi/domain';
import type { LabelRow } from '@symposi/labels';
import type { CachedReader, CacheStore, Clock, FetchResult, Handler, Outbox } from '@symposi/offline';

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
    { provide: BOOKMARK_WRITES, useFactory: (): BookmarkWrites => bookmarkWrites(inject(READER)) },
    { provide: FEEDBACK_WRITES, useFactory: (): FeedbackWrites => feedbackWrites(inject(READER), inject(REFUSALS)) },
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

/** Loads the offline package once. Calling it gives the reader; `.outbox()` gives the queue of writes that shares its store. */
type ReaderLoader = (() => Promise<CachedReader>) & { outbox(): Promise<Outbox> };
const READER = new InjectionToken<ReaderLoader>('OFFLINE_READER');

/** Who wants to hear that a queued feedback submission was refused for good (the outbox drops it, then calls these). */
type Refusals = Set<(eventId: string, sessionId: string) => void>;
const REFUSALS = new InjectionToken<Refusals>('OFFLINE_FEEDBACK_REFUSALS', { providedIn: 'root', factory: () => new Set() });

/** Creates the reader on first use (loading `@symposi/offline`), and starts refreshing stale tables on foreground and reconnect. */
function lazyReader(injector: Injector, network: Network, options: { store?: CacheStore; clock?: Clock }): ReaderLoader {
  let loading: Promise<{ reader: CachedReader; outbox: Outbox }> | null = null;
  const load = () =>
    (loading ??= import('@symposi/offline').then(({ CacheDb, CachedReader, DexieStore, Outbox, RefreshCoordinator, ResilientStore }) => {
      // Looked up when used: SessionStore itself depends on the cache lifecycle above.
      const session = () => injector.get(SessionStore);
      const canFetch = () => network.isOnline() && !session().expired();
      const store = options.store ?? new ResilientStore(new DexieStore(new CacheDb()));
      const reader = new CachedReader({ clock: options.clock, store, canFetch });
      const triggers = {
        onForeground: (cb: () => void) => {
          const handler = () => document.visibilityState === 'visible' && cb();
          document.addEventListener('visibilitychange', handler);
          return () => document.removeEventListener('visibilitychange', handler);
        },
        onOnline: (cb: () => void) => network.onOnline(cb),
      };
      new RefreshCoordinator(reader, triggers).start();
      const outbox = new Outbox({
        store, reader, clock: options.clock, canSend: canFetch, userId: () => session().userId(),
        handlers: { ...bookmarkHandlers(() => injector.get(BOOKMARKS_REPOSITORY)), ...feedbackHandlers(() => injector.get(FEEDBACK_REPOSITORY)) },
        // A write the server refused for good: bring the cached rows of that kind back in line with the server.
        onDropped: (record) => {
          if (record.kind.startsWith('feedback.')) {
            void reader.refresh<SessionFeedback>('sessionFeedback', record.scopeId, () => injector.get(FEEDBACK_REPOSITORY).listOwn(record.scopeId));
            const sessionId = (record.payload as { sessionId: string }).sessionId;
            injector.get(REFUSALS).forEach((l) => l(record.scopeId, sessionId));
            return;
          }
          void reader.refresh<Bookmark>('bookmarks', record.scopeId, () => injector.get(BOOKMARKS_REPOSITORY).list(record.scopeId));
        },
      });
      outbox.start(triggers);
      return { reader, outbox };
    }));
  const loader = (async () => (await load()).reader) as ReaderLoader;
  loader.outbox = async () => (await load()).outbox;
  return loader;
}

/** Sends bookmark writes through the repository. A refusal by the database is permanent; anything else is retried. */
function bookmarkHandlers(repo: () => BookmarksRepository): Record<string, Handler> {
  type Add = { organisationId: string; eventId: string; sessionId: string };
  return {
    'bookmark.add': async (payload: Add) => {
      const r = await repo().add({ organisationId: payload.organisationId, eventId: payload.eventId }, payload.sessionId);
      if (!r.ok) return { ok: false, labelKey: r.labelKey, permanent: r.labelKey === 'content.error.not_allowed' };
      const row: Bookmark = { id: payload.sessionId, organisationId: payload.organisationId, eventId: payload.eventId, sessionId: payload.sessionId, createdAt: new Date().toISOString() };
      return { ok: true, apply: { table: 'bookmarks', upsert: [row] } };
    },
    'bookmark.remove': async (payload: { sessionId: string }) => {
      const r = await repo().remove(payload.sessionId);
      if (!r.ok) return { ok: false, labelKey: r.labelKey, permanent: r.labelKey === 'content.error.not_allowed' };
      return { ok: true, apply: { table: 'bookmarks', remove: [payload.sessionId] } };
    },
  } as Record<string, Handler>;
}

/** The bookmark port for the screens: changes go to the outbox (stored first, sent in order), and what is still queued can be read back. */
function bookmarkWrites(loadReader: ReaderLoader): BookmarkWrites {
  const readable = (o: { kind: string; payload: unknown }) => ({ sessionId: (o.payload as { sessionId: string }).sessionId, bookmarked: o.kind === 'bookmark.add' });
  return {
    async set(scope, sessionId, bookmarked) {
      const outbox = await loadReader.outbox();
      await outbox.enqueue(bookmarked ? 'bookmark.add' : 'bookmark.remove', `bookmark:${sessionId}`, { ...scope, sessionId }, scope.eventId);
    },
    async pending(eventId) {
      return (await (await loadReader.outbox()).pending()).filter((o) => o.scopeId === eventId && o.kind.startsWith('bookmark.')).map(readable);
    },
    subscribe(listener) {
      let off: (() => void) | null = null;
      let closed = false;
      void loadReader.outbox().then((outbox) => {
        if (closed) return;
        off = outbox.subscribe(listener);
      });
      return () => {
        closed = true;
        off?.();
      };
    },
  };
}

/** Sends feedback through the repository. A refusal by the database is permanent; anything else is retried. */
function feedbackHandlers(repo: () => FeedbackRepository): Record<string, Handler> {
  return {
    'feedback.submit': async (payload: FeedbackInput) => {
      const r = await repo().submit(payload);
      if (!r.ok) return { ok: false, labelKey: r.labelKey, permanent: r.labelKey === 'feedback.error.not_sent' || r.labelKey === 'feedback.error.rating_required' || r.labelKey === 'feedback.error.comment_too_long' || r.labelKey === 'content.error.empty' };
      return { ok: true, apply: { table: 'sessionFeedback', upsert: [r.value] } };
    },
  } as Record<string, Handler>;
}

/** The feedback port for the screens: submissions go to the outbox (stored first, sent in order, the last per session wins), and what is still queued can be read back. */
function feedbackWrites(loadReader: ReaderLoader, refusals: Refusals): FeedbackWrites {
  const readable = (o: { payload: unknown }): PendingFeedback => {
    const p = o.payload as FeedbackInput;
    return { sessionId: p.sessionId, rating: p.rating, comment: p.comment ?? null, submittedAt: p.submittedAt ?? new Date().toISOString() };
  };
  return {
    async submit(input) {
      const outbox = await loadReader.outbox();
      await outbox.enqueue('feedback.submit', `feedback:${input.sessionId}`, input, input.eventId);
    },
    async pending(eventId) {
      return (await (await loadReader.outbox()).pending()).filter((o) => o.scopeId === eventId && o.kind === 'feedback.submit').map(readable);
    },
    subscribe(listener) {
      let off: (() => void) | null = null;
      let closed = false;
      void loadReader.outbox().then((outbox) => {
        if (closed) return;
        off = outbox.subscribe(listener);
      });
      return () => {
        closed = true;
        off?.();
      };
    },
    onRefused(listener) {
      refusals.add(listener);
      return () => refusals.delete(listener);
    },
  };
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

  const bookmarkFetcher = (id: string) => () => injector.get(BOOKMARKS_REPOSITORY).list(id);
  const feedbackFetcher = (id: string) => () => injector.get(FEEDBACK_REPOSITORY).listOwn(id);

  const pollFetchers = (id: string) => ({
    polls: () => injector.get(POLLS_REPOSITORY).list(id),
    options: () => injector.get(POLLS_REPOSITORY).listOptions(id),
    votes: () => injector.get(POLLS_REPOSITORY).listOwnVotes(id),
  });

  return {
    async polls(eventId) {
      const reader = await loadReader();
      const f = pollFetchers(eventId);
      const [polls, options, votes] = await Promise.all([
        reader.read<Poll>('polls', eventId, f.polls),
        reader.read<PollOption>('pollOptions', eventId, f.options),
        reader.read<PollVote>('pollVotes', eventId, f.votes),
      ]);
      return combinePolls({ polls, options, votes });
    },

    async refreshPolls(eventId) {
      const reader = await loadReader();
      const f = pollFetchers(eventId);
      const [polls, options, votes] = await Promise.all([
        reader.refresh<Poll>('polls', eventId, f.polls),
        reader.refresh<PollOption>('pollOptions', eventId, f.options),
        reader.refresh<PollVote>('pollVotes', eventId, f.votes),
      ]);
      return mergePolls({ polls, options, votes });
    },

    async recordPollVote(eventId, vote) {
      await (await loadReader()).applyRows<PollVote>('pollVotes', eventId, { upsert: [vote] });
    },

    async bookmarks(eventId) {
      return (await loadReader()).read<Bookmark>('bookmarks', eventId, bookmarkFetcher(eventId));
    },

    async feedback(eventId) {
      return (await loadReader()).read<SessionFeedback>('sessionFeedback', eventId, feedbackFetcher(eventId));
    },

    async schedule(eventId) {
      const reader = await loadReader();
      const f = scheduleFetchers(eventId);
      void reader.read<Bookmark>('bookmarks', eventId, bookmarkFetcher(eventId)); // the person's bookmarks and feedback are kept fresh with the schedule they belong to
      void reader.read<SessionFeedback>('sessionFeedback', eventId, feedbackFetcher(eventId));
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
      void reader.refresh<Bookmark>('bookmarks', eventId, bookmarkFetcher(eventId));
      void reader.refresh<SessionFeedback>('sessionFeedback', eventId, feedbackFetcher(eventId));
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
