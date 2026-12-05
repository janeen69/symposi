import { InjectionToken, Injector, inject } from '@angular/core';
import type { Bookmark, BookmarksRepository, ContentRepository, EventContent, EventPolls, EventSummary, EventsRepository, FeedbackRepository, PollVote, PollsRepository, Schedule, ScheduleRepository, SessionFeedback } from '@symposi/data-access';
import type { CachedResult, EventStatus, Live } from '@symposi/domain';
import type { LabelRow } from '@symposi/labels';
import { NETWORK } from './network';
import { BOOKMARKS_REPOSITORY, CONTENT_REPOSITORY, EVENTS_REPOSITORY, FEEDBACK_REPOSITORY, LABELS_REPOSITORY, POLLS_REPOSITORY, SCHEDULE_REPOSITORY } from './symposi';

/**
 * An event's content as one result: the four tables together. Same flags as `CachedResult`:
 * `refreshing` while any table refreshes, `lastRefreshedAt` the oldest of the four (null until all have loaded once).
 */
export type ContentResult = Omit<CachedResult<never>, 'data'> & { data: EventContent };
export interface LiveContent {
  get(): ContentResult;
  subscribe(listener: (value: ContentResult) => void): () => void;
  done(): Promise<ContentResult>;
}

export const EMPTY_CONTENT: EventContent = { faqGroups: [], faqEntries: [], venues: [], infoPages: [] };

type ContentKey = keyof EventContent;
type Results = { [K in ContentKey]: CachedResult<EventContent[K][number]> };
type Lives = { [K in ContentKey]: Live<EventContent[K][number]> };
const KEYS: ContentKey[] = ['faqGroups', 'faqEntries', 'venues', 'infoPages'];

/** The four tables' results as one. */
export function mergeContent(parts: Results): ContentResult {
  const all = KEYS.map((k) => parts[k] as CachedResult<unknown>);
  const allowed = all.map((r) => r.nextRefreshAllowedAt).filter((t): t is number => t !== null);
  return {
    data: { faqGroups: parts.faqGroups.data, faqEntries: parts.faqEntries.data, venues: parts.venues.data, infoPages: parts.infoPages.data },
    refreshing: all.some((r) => r.refreshing),
    lastRefreshedAt: all.some((r) => r.lastRefreshedAt === null) ? null : Math.min(...all.map((r) => r.lastRefreshedAt as number)),
    error: all.find((r) => r.error)?.error ?? null,
    offline: all.some((r) => r.offline),
    // A refresh is refused only when every table would refuse it.
    nextRefreshAllowedAt: allowed.length === all.length ? Math.min(...allowed) : null,
  };
}

/** The four live tables as one live result. */
export function combineContent(lives: Lives): LiveContent {
  const get = () => mergeContent({ faqGroups: lives.faqGroups.get(), faqEntries: lives.faqEntries.get(), venues: lives.venues.get(), infoPages: lives.infoPages.get() });
  return {
    get,
    subscribe(listener) {
      const off = KEYS.map((k) => (lives[k] as Live<unknown>).subscribe(() => listener(get())));
      return () => off.forEach((f) => f());
    },
    async done() {
      await Promise.all(KEYS.map((k) => (lives[k] as Live<unknown>).done()));
      return get();
    },
  };
}

/** An event's schedule as one result: the six tables together, with the same flags as `ContentResult`. */
export type ScheduleResult = Omit<CachedResult<never>, 'data'> & { data: Schedule };
export interface LiveSchedule {
  get(): ScheduleResult;
  subscribe(listener: (value: ScheduleResult) => void): () => void;
  done(): Promise<ScheduleResult>;
}

export const EMPTY_SCHEDULE: Schedule = { tracks: [], rooms: [], sessionTypes: [], speakers: [], sessions: [], sessionSpeakers: [] };

type ScheduleKey = keyof Schedule;
type ScheduleResults = { [K in ScheduleKey]: CachedResult<Schedule[K][number]> };
type ScheduleLives = { [K in ScheduleKey]: Live<Schedule[K][number]> };
const SCHEDULE_KEYS: ScheduleKey[] = ['tracks', 'rooms', 'sessionTypes', 'speakers', 'sessions', 'sessionSpeakers'];

/** The six tables' results as one. */
export function mergeSchedule(parts: ScheduleResults): ScheduleResult {
  const all = SCHEDULE_KEYS.map((k) => parts[k] as CachedResult<unknown>);
  const allowed = all.map((r) => r.nextRefreshAllowedAt).filter((t): t is number => t !== null);
  return {
    data: { tracks: parts.tracks.data, rooms: parts.rooms.data, sessionTypes: parts.sessionTypes.data, speakers: parts.speakers.data, sessions: parts.sessions.data, sessionSpeakers: parts.sessionSpeakers.data },
    refreshing: all.some((r) => r.refreshing),
    lastRefreshedAt: all.some((r) => r.lastRefreshedAt === null) ? null : Math.min(...all.map((r) => r.lastRefreshedAt as number)),
    error: all.find((r) => r.error)?.error ?? null,
    offline: all.some((r) => r.offline),
    // A refresh is refused only when every table would refuse it.
    nextRefreshAllowedAt: allowed.length === all.length ? Math.min(...allowed) : null,
  };
}

/** The six live tables as one live result. */
export function combineSchedule(lives: ScheduleLives): LiveSchedule {
  const get = () => mergeSchedule({
    tracks: lives.tracks.get(), rooms: lives.rooms.get(), sessionTypes: lives.sessionTypes.get(),
    speakers: lives.speakers.get(), sessions: lives.sessions.get(), sessionSpeakers: lives.sessionSpeakers.get(),
  });
  return {
    get,
    subscribe(listener) {
      const off = SCHEDULE_KEYS.map((k) => (lives[k] as Live<unknown>).subscribe(() => listener(get())));
      return () => off.forEach((f) => f());
    },
    async done() {
      await Promise.all(SCHEDULE_KEYS.map((k) => (lives[k] as Live<unknown>).done()));
      return get();
    },
  };
}

/** An event's polls as one result: the polls, their answers and the person's own votes, with the same flags as `ContentResult`. */
export type PollsResult = Omit<CachedResult<never>, 'data'> & { data: EventPolls };
export interface LivePolls {
  get(): PollsResult;
  subscribe(listener: (value: PollsResult) => void): () => void;
  done(): Promise<PollsResult>;
}

export const EMPTY_POLLS: EventPolls = { polls: [], options: [], votes: [] };

type PollsKey = keyof EventPolls;
type PollsResults = { [K in PollsKey]: CachedResult<EventPolls[K][number]> };
type PollsLives = { [K in PollsKey]: Live<EventPolls[K][number]> };
const POLLS_KEYS: PollsKey[] = ['polls', 'options', 'votes'];

/** The three tables' results as one. */
export function mergePolls(parts: PollsResults): PollsResult {
  const all = POLLS_KEYS.map((k) => parts[k] as CachedResult<unknown>);
  const allowed = all.map((r) => r.nextRefreshAllowedAt).filter((t): t is number => t !== null);
  return {
    data: { polls: parts.polls.data, options: parts.options.data, votes: parts.votes.data },
    refreshing: all.some((r) => r.refreshing),
    lastRefreshedAt: all.some((r) => r.lastRefreshedAt === null) ? null : Math.min(...all.map((r) => r.lastRefreshedAt as number)),
    error: all.find((r) => r.error)?.error ?? null,
    offline: all.some((r) => r.offline),
    nextRefreshAllowedAt: allowed.length === all.length ? Math.min(...allowed) : null,
  };
}

/** The three live tables as one live result. */
export function combinePolls(lives: PollsLives): LivePolls {
  const get = () => mergePolls({ polls: lives.polls.get(), options: lives.options.get(), votes: lives.votes.get() });
  return {
    get,
    subscribe(listener) {
      const off = POLLS_KEYS.map((k) => (lives[k] as Live<unknown>).subscribe(() => listener(get())));
      return () => off.forEach((f) => f());
    },
    async done() {
      await Promise.all(POLLS_KEYS.map((k) => (lives[k] as Live<unknown>).done()));
      return get();
    },
  };
}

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
  /** The event's published FAQ, venues and information pages (four cached tables, read together). */
  eventContent(eventId: string): Promise<LiveContent>;
  /** The refresh button for content: each table is refused (no request) inside its own minimum interval. */
  refreshEventContent(eventId: string): Promise<ContentResult>;
  /** The event's published schedule (six cached tables, read together). */
  schedule(eventId: string): Promise<LiveSchedule>;
  /** The refresh button for the schedule: each table is refused (no request) inside its own minimum interval. */
  refreshSchedule(eventId: string): Promise<ScheduleResult>;
  /** The person's own bookmarks in the event (one cached table; the attendee app supplies the cache-backed one). */
  bookmarks(eventId: string): Promise<Live<Bookmark>>;
  /** The person's own feedback on the event's sessions (one cached table, read with the schedule; the attendee app supplies the cache-backed one). */
  feedback(eventId: string): Promise<Live<SessionFeedback>>;
  /** The event's polls, their answers and the person's own votes (three cached tables, read together; the attendee app supplies the cache-backed one). */
  polls(eventId: string): Promise<LivePolls>;
  /** The refresh button for polls: each table is refused (no request) inside its own minimum interval. */
  refreshPolls(eventId: string): Promise<PollsResult>;
  /** Writes a vote the server has accepted into the cache, with no request, so reopening the poll needs none. The default has no cache and does nothing. */
  recordPollVote(eventId: string, vote: PollVote): Promise<void>;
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
    const content = () => injector.get(CONTENT_REPOSITORY) as Pick<ContentRepository, 'listContent'>;
    const contentResult = async (eventId: string): Promise<ContentResult> => {
      const none = (offline: boolean, error: ContentResult['error'] = null): ContentResult => ({ data: EMPTY_CONTENT, refreshing: false, lastRefreshedAt: null, error, offline, nextRefreshAllowedAt: null });
      if (!network.isOnline()) return none(true);
      const r = await content().listContent(eventId);
      return r.ok ? { ...none(false), data: r.value, lastRefreshedAt: Date.now() } : none(!network.isOnline(), r.labelKey);
    };
    const schedules = () => injector.get(SCHEDULE_REPOSITORY) as Pick<ScheduleRepository, 'listSchedule'>;
    const scheduleResult = async (eventId: string): Promise<ScheduleResult> => {
      const none = (offline: boolean, error: ScheduleResult['error'] = null): ScheduleResult => ({ data: EMPTY_SCHEDULE, refreshing: false, lastRefreshedAt: null, error, offline, nextRefreshAllowedAt: null });
      if (!network.isOnline()) return none(true);
      const r = await schedules().listSchedule(eventId);
      return r.ok ? { ...none(false), data: r.value, lastRefreshedAt: Date.now() } : none(!network.isOnline(), r.labelKey);
    };
    const bookmarkRepo = () => injector.get(BOOKMARKS_REPOSITORY) as Pick<BookmarksRepository, 'list'>;
    const bookmarkResult = async (eventId: string): Promise<CachedResult<Bookmark>> => {
      if (!network.isOnline()) return { data: [], refreshing: false, lastRefreshedAt: null, error: null, offline: true, nextRefreshAllowedAt: null };
      const r = await bookmarkRepo().list(eventId);
      return { data: r.ok ? r.value : [], refreshing: false, lastRefreshedAt: r.ok ? Date.now() : null, error: r.ok ? null : r.labelKey, offline: !r.ok && !network.isOnline(), nextRefreshAllowedAt: null };
    };
    const feedbackRepo = () => injector.get(FEEDBACK_REPOSITORY) as Pick<FeedbackRepository, 'listOwn'>;
    const feedbackResult = async (eventId: string): Promise<CachedResult<SessionFeedback>> => {
      if (!network.isOnline()) return { data: [], refreshing: false, lastRefreshedAt: null, error: null, offline: true, nextRefreshAllowedAt: null };
      const r = await feedbackRepo().listOwn(eventId);
      return { data: r.ok ? r.value : [], refreshing: false, lastRefreshedAt: r.ok ? Date.now() : null, error: r.ok ? null : r.labelKey, offline: !r.ok && !network.isOnline(), nextRefreshAllowedAt: null };
    };
    const pollRepo = () => injector.get(POLLS_REPOSITORY) as Pick<PollsRepository, 'listEventPolls'>;
    const pollsResult = async (eventId: string): Promise<PollsResult> => {
      const none = (offline: boolean, error: PollsResult['error'] = null): PollsResult => ({ data: EMPTY_POLLS, refreshing: false, lastRefreshedAt: null, error, offline, nextRefreshAllowedAt: null });
      if (!network.isOnline()) return none(true);
      const r = await pollRepo().listEventPolls(eventId);
      return r.ok ? { ...none(false), data: r.value, lastRefreshedAt: Date.now() } : none(!network.isOnline(), r.labelKey);
    };
    return {
      polls: async (eventId) => {
        const value = await pollsResult(eventId);
        return { get: () => value, subscribe: () => () => undefined, done: () => Promise.resolve(value) };
      },
      refreshPolls: pollsResult,
      recordPollVote: async () => undefined,
      bookmarks: async (eventId) => staticLive(await bookmarkResult(eventId)),
      feedback: async (eventId) => staticLive(await feedbackResult(eventId)),
      schedule: async (eventId) => {
        const value = await scheduleResult(eventId);
        return { get: () => value, subscribe: () => () => undefined, done: () => Promise.resolve(value) };
      },
      refreshSchedule: scheduleResult,
      eventContent: async (eventId) => {
        const value = await contentResult(eventId);
        return { get: () => value, subscribe: () => () => undefined, done: () => Promise.resolve(value) };
      },
      refreshEventContent: contentResult,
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
