import type { LabelKey } from './labels/registry';

// Shapes shared by the attendee cache (packages/offline) and the Angular glue that reads it.
// Types only, so the package stays dependency-free and safe for browsers.

/** cache-first: show what is held, refresh when stale. network-first: ask the server, fall back to what is held. cache-only: never ask. */
export const READ_MODES = ['cache-first', 'network-first', 'cache-only'] as const;
export type ReadMode = (typeof READ_MODES)[number];

/** What a read reports to the screen: the rows plus everything needed to show a loading bar or a refresh button. */
export type CachedResult<T> = {
  data: T[];
  /** A network refresh is in progress: show a loading indicator. */
  refreshing: boolean;
  /** Device-clock time (ms) of the last successful refresh; null when nothing has been fetched yet. */
  lastRefreshedAt: number | null;
  /** Why the last refresh failed, by label key; null when it did not. */
  error: LabelKey | null;
  /** The server could not be asked because the device is offline or the stored session has expired. */
  offline: boolean;
  /** Earliest time (ms) a manual refresh will be accepted; null when one is allowed now. */
  nextRefreshAllowedAt: number | null;
};

/** A result that changes over time: the cached rows first, the fresh rows when the refresh finishes. */
export interface Live<T> {
  get(): CachedResult<T>;
  /** Calls back on every change; returns the unsubscribe function. */
  subscribe(listener: (value: CachedResult<T>) => void): () => void;
  /** Resolves when any refresh in progress has finished (immediately when there is none). */
  done(): Promise<CachedResult<T>>;
}
