const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** How long a cached table is trusted, and how often it may ask the server. One entry per cacheable table. */
export type TableConfig = {
  /** Whose data it is: one person's own list, or one event's. Every read names its scope, so scopes never mix. */
  scope: 'user' | 'event';
  /** After this long (ms) the data is stale and a read refreshes it. */
  staleMs: number;
  /** Smallest gap (ms) between two requests for the table and scope, successful or not. */
  minRefreshMs: number;
  /** Whether the screen may offer a refresh button. */
  manualRefresh: boolean;
  /** Used when the caller does not pick a mode. */
  mode: 'cache-first' | 'network-first' | 'cache-only';
  /** The rows are the events the person can read: after a refresh, event-scoped data of any other event is removed. */
  listsEvents?: true;
};

/**
 * The cacheable tables. Add an entry to cache another one; a table that is not here cannot be read.
 * The attendee app lists only published and live events, a constant for the whole app, so the
 * `myEvents` cache never mixes different status filters.
 */
export const TABLES = {
  myEvents: { scope: 'user', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first', listsEvents: true },
  labels: { scope: 'event', staleMs: HOUR, minRefreshMs: 30_000, manualRefresh: false, mode: 'cache-first' },
  // An event's published content. Four tables mirroring the database, refreshed together by the screens.
  faqGroups: { scope: 'event', staleMs: 30 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  faqEntries: { scope: 'event', staleMs: 30 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  venues: { scope: 'event', staleMs: 30 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  infoPages: { scope: 'event', staleMs: 30 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  // An event's schedule. Six tables mirroring the database, refreshed together by the screens. A schedule
  // changes more often than static content (a room moves on the day), so it is trusted for less time.
  tracks: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  rooms: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  sessionTypes: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  speakers: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  sessions: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  sessionSpeakers: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  // The person's own bookmarks of the event's sessions. Read and refreshed with the schedule (which has the refresh button).
  bookmarks: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: false, mode: 'cache-first' },
  // The person's own feedback on the event's sessions (never anyone else's). Read and refreshed with the schedule.
  sessionFeedback: { scope: 'event', staleMs: 10 * MINUTE, minRefreshMs: 30_000, manualRefresh: false, mode: 'cache-first' },
  // An event's polls, for reading offline: the polls, their answers and the person's own votes, read and refreshed
  // together. A poll opens, closes or changes state while nobody is looking, so they are trusted for one minute. Totals
  // are never cached (the server decides who sees them and when). Votes are written online only, never queued.
  polls: { scope: 'event', staleMs: MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  pollOptions: { scope: 'event', staleMs: MINUTE, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first' },
  pollVotes: { scope: 'event', staleMs: MINUTE, minRefreshMs: 30_000, manualRefresh: false, mode: 'cache-first' },
} as const satisfies Record<string, TableConfig>;

export type TableName = keyof typeof TABLES;
export type TableRegistry = Readonly<Record<string, TableConfig>>;

/** Problems with a registry, as readable lines; empty when it is sound. */
export function validateRegistry(registry: TableRegistry): string[] {
  const problems: string[] = [];
  for (const [name, t] of Object.entries(registry)) {
    if (!(t.staleMs > 0)) problems.push(`${name}: staleMs must be positive`);
    if (!(t.minRefreshMs > 0)) problems.push(`${name}: minRefreshMs must be positive`);
    if (t.minRefreshMs > t.staleMs) problems.push(`${name}: minRefreshMs must not exceed staleMs`);
    if (t.scope !== 'user' && t.scope !== 'event') problems.push(`${name}: scope must be user or event`);
    if (typeof t.manualRefresh !== 'boolean') problems.push(`${name}: manualRefresh must be declared`);
    if (!['cache-first', 'network-first', 'cache-only'].includes(t.mode)) problems.push(`${name}: mode must be declared`);
    if (t.listsEvents && t.scope !== 'user') problems.push(`${name}: listsEvents needs the user scope`);
  }
  return problems;
}
