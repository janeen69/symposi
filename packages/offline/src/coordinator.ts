import type { CachedReader } from './reader';

/** What the coordinator listens to; the Angular glue passes the real window, document and `NETWORK`. */
export type Triggers = {
  /** Calls back when the page becomes visible again; returns the unsubscribe function. */
  onForeground(callback: () => void): () => void;
  /** Calls back when the device comes back online; returns the unsubscribe function. */
  onOnline(callback: () => void): () => void;
};

/**
 * Refreshes what is on screen and stale when the app returns to the foreground or the device
 * reconnects. It refreshes only slots somebody is subscribed to, only when stale, and the reader
 * still enforces each table's minimum interval, so these triggers cannot flood the server.
 */
export class RefreshCoordinator {
  private stops: (() => void)[] = [];

  constructor(private readonly reader: CachedReader, private readonly triggers: Triggers) {}

  start(): void {
    if (this.stops.length) return;
    const run = () => void this.reader.refreshStale();
    this.stops = [this.triggers.onForeground(run), this.triggers.onOnline(run)];
  }

  stop(): void {
    for (const stop of this.stops) stop();
    this.stops = [];
  }
}
