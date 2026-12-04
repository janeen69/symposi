import type { LabelKey } from '@symposi/domain';
import { systemClock, type Clock } from './clock';
import type { Triggers } from './coordinator';
import type { CachedReader } from './reader';
import type { CacheStore, OutboxRecord } from './store';

/**
 * What a handler says about one write. `apply` is the change to make to the cached rows when the server accepted it
 * (so the cache matches without a request). `permanent` marks a refusal that retrying cannot fix: the write is dropped.
 */
export type HandlerResult =
  | { ok: true; apply?: { table: string; upsert?: { id: string }[]; remove?: string[] } }
  | { ok: false; labelKey: LabelKey; permanent?: boolean };

/** Sends one kind of write. It is built from a repository by the app, so this package knows no Supabase. */
export type Handler = (payload: never, record: OutboxRecord) => Promise<HandlerResult>;

export type OutboxOptions = {
  store: CacheStore;
  reader: Pick<CachedReader, 'applyRows'>;
  /** One handler per `kind`. A queued write whose kind has no handler is dropped (it can never be sent). */
  handlers: Record<string, Handler>;
  /** Whose writes these are; null before sign-in (nothing is sent). */
  userId: () => string | null;
  /** False while offline or with an expired session: nothing is sent. */
  canSend: () => boolean;
  clock?: Clock;
  /** Runs `fn` after `ms`; returns a cancel function. Default: setTimeout. */
  schedule?: (fn: () => void, ms: number) => () => void;
  /** Called with each write the server refused for good, so the screen can bring its cached rows back in line. */
  onDropped?: (record: OutboxRecord, labelKey: LabelKey | null) => void;
  newId?: () => string;
};

const BASE_DELAY = 5_000;
const MAX_DELAY = 5 * 60_000;

/**
 * The attendee app's ordered queue of writes made while online or offline. A write is stored on the device first,
 * then sent one at a time in the order it was made. A temporary failure keeps it (and everything after it) queued and
 * retries later with a growing delay; a permanent refusal drops only that write. A later write with the same `key`
 * replaces an earlier queued one, so repeated taps leave one write. Handlers must be idempotent: a write may be sent
 * twice if the app is closed before the answer arrives.
 */
export class Outbox {
  private readonly store: CacheStore;
  private readonly clock: Clock;
  private readonly schedule: (fn: () => void, ms: number) => () => void;
  private readonly newId: () => string;
  private readonly listeners = new Set<() => void>();
  private draining: Promise<void> | null = null;
  private again = false;
  private cancelRetry: (() => void) | null = null;
  private stops: (() => void)[] = [];

  constructor(private readonly opts: OutboxOptions) {
    this.store = opts.store;
    this.clock = opts.clock ?? systemClock;
    this.schedule = opts.schedule ?? ((fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); });
    this.newId = opts.newId ?? (() => crypto.randomUUID());
  }

  /** Queues a write for an event and starts sending. Resolves once it is stored (not sent). */
  async enqueue(kind: string, key: string, payload: unknown, scopeId: string): Promise<void> {
    const userId = this.opts.userId();
    if (userId === null) throw new Error('The outbox has no user: sign in first');
    await this.store.enqueue({ id: this.newId(), userId, scopeId, kind, key, payload, createdAt: this.clock.now(), attempts: 0, lastError: null });
    this.notify();
    void this.drain();
  }

  /** The signed-in person's queued writes, oldest first. */
  async pending(): Promise<OutboxRecord[]> {
    const userId = this.opts.userId();
    return (await this.store.listOutbox()).filter((o) => o.userId === userId);
  }

  /** Calls back whenever the queue changes (a write queued, sent or dropped); returns the unsubscribe function. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Sends what can be sent now. One pass runs at a time: a call during a pass makes it look again afterwards
   * (unless a write just failed temporarily, which waits for its retry timer).
   */
  drain(): Promise<void> {
    this.again = true;
    if (!this.draining) {
      this.draining = (async () => {
        let blocked = false;
        while (this.again && !blocked) {
          this.again = false;
          blocked = await this.pass();
        }
        // Cleared before returning, so a call made right after the last look starts a new pass instead of joining this one.
        this.draining = null;
      })();
    }
    return this.draining;
  }

  /** Sends when the device reconnects and when the app returns to the foreground. */
  start(triggers: Triggers): void {
    if (this.stops.length) return;
    const run = () => void this.drain();
    this.stops = [triggers.onForeground(run), triggers.onOnline(run)];
  }

  stop(): void {
    for (const stop of this.stops) stop();
    this.stops = [];
    this.cancelRetry?.();
    this.cancelRetry = null;
  }

  // ------------------------------------------------------------------------------------ internals

  private notify() {
    for (const fn of [...this.listeners]) fn();
  }

  /** Sends queued writes in order. Returns true if a temporary failure stopped it (a retry is scheduled). */
  private async pass(): Promise<boolean> {
    this.cancelRetry?.();
    this.cancelRetry = null;
    for (;;) {
      const userId = this.opts.userId();
      if (userId === null || !this.opts.canSend()) return false;
      const record = (await this.store.listOutbox()).find((o) => o.userId === userId);
      if (!record) return false;

      const handler = this.opts.handlers[record.kind];
      let result: HandlerResult;
      try {
        result = handler ? await handler(record.payload as never, record) : { ok: false, labelKey: 'content.error.generic' as LabelKey, permanent: true };
      } catch {
        result = { ok: false, labelKey: 'content.error.generic' as LabelKey };
      }

      // The write is gone (signed out, or replaced by a newer one while it was being sent): apply nothing, and look at the queue again.
      // The loop's first lines stop if nobody is signed in now. A replaced write's answer is ignored: its replacement says the final state.
      const stillThere = (await this.store.listOutbox()).some((o) => o.seq === record.seq);
      if (!stillThere) {
        this.notify();
        continue;
      }
      if (this.opts.userId() !== userId) return false;

      if (result.ok) {
        if (result.apply) await this.opts.reader.applyRows(result.apply.table, record.scopeId, { upsert: result.apply.upsert, remove: result.apply.remove });
        await this.store.removeOutbox(record.seq as number);
        this.notify();
        continue;
      }
      if (result.permanent) {
        await this.store.removeOutbox(record.seq as number);
        this.notify();
        this.opts.onDropped?.(record, result.labelKey);
        continue;
      }
      // Temporary: keep it first in line, remember the attempt, and try again later.
      const attempts = record.attempts + 1;
      await this.store.updateOutbox({ ...record, attempts, lastError: result.labelKey });
      const delay = Math.min(MAX_DELAY, BASE_DELAY * 2 ** (attempts - 1));
      this.cancelRetry = this.schedule(() => void this.drain(), delay);
      return true;
    }
  }
}
