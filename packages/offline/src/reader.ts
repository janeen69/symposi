import type { CachedResult, LabelKey, Live, ReadMode } from '@symposi/domain';
import { systemClock, type Clock } from './clock';
import { TABLES, validateRegistry, type TableConfig, type TableRegistry } from './registry';
import type { CacheStore, MetaRecord, RowChanges } from './store';

/** What a fetcher returns: the same shape as a data-access `Result`, restated so this package needs no Supabase types. */
export type FetchResult<T> = { ok: true; value: T[] } | { ok: false; labelKey: LabelKey };
export type Fetcher<T> = () => Promise<FetchResult<T>>;

export type ReaderOptions = {
  store: CacheStore;
  registry?: TableRegistry;
  clock?: Clock;
  /** Whether a request may be made now: false while offline, or while the stored session has expired. */
  canFetch: () => boolean;
};

type Key = string;
type Slot<T = unknown> = {
  table: string;
  scopeId: string;
  fetcher: Fetcher<T>;
  value: CachedResult<T>;
  listeners: Set<(v: CachedResult<T>) => void>;
  inflight: Promise<CachedResult<T>> | null;
  live: Live<T>;
};

/**
 * The cache-first reader. One slot per table and scope: readers of the same one share the result,
 * and a refresh already in flight is joined, so the server is asked once. No framework, no Supabase.
 */
export class CachedReader {
  private readonly store: CacheStore;
  private readonly registry: TableRegistry;
  private readonly clock: Clock;
  private readonly canFetch: () => boolean;
  private readonly slots = new Map<Key, Slot>();
  private userId: string | null = null;
  /** Bumped by every wipe, so a request that was in flight at sign-out cannot write its rows afterwards. */
  private generation = 0;

  constructor(opts: ReaderOptions) {
    this.store = opts.store;
    this.registry = opts.registry ?? TABLES;
    this.clock = opts.clock ?? systemClock;
    this.canFetch = opts.canFetch;
    const problems = validateRegistry(this.registry);
    if (problems.length) throw new Error(`Invalid cache registry: ${problems.join('; ')}`);
  }

  // ------------------------------------------------------------------ ownership and clearing

  /**
   * Says whose data this is. If the cache belongs to someone else it is emptied first, so one
   * person's rows are never readable by the next person to sign in on the same device.
   */
  async bindUser(userId: string): Promise<void> {
    if (this.userId === userId) return;
    const stored = await this.store.getOwner();
    if (stored !== null && stored !== userId) await this.wipe();
    if (stored !== userId) await this.store.setOwner(userId);
    this.userId = userId;
  }

  /** Sign-out: removes every row, every timestamp and the owner, and forgets what is held in memory. */
  async clearAll(): Promise<void> {
    this.userId = null;
    await this.wipe();
  }

  private async wipe() {
    this.generation++;
    this.slots.clear();
    await this.store.clearAll();
  }

  // ----------------------------------------------------------------------------------- reading

  /**
   * Returns once the cached rows are known (so `get()` already holds them); the refresh, if one
   * is due, carries on in the background and the result changes when it lands.
   */
  async read<T>(table: string, scopeId: string, fetcher: Fetcher<T>, opts: { mode?: ReadMode } = {}): Promise<Live<T>> {
    const config = this.config(table);
    const mode = opts.mode ?? config.mode;
    const slot = await this.slot<T>(table, scopeId, fetcher);
    const meta = await this.store.getMeta(table, scopeId);
    this.apply(slot, { lastRefreshedAt: meta?.lastRefreshedAt ?? null, nextRefreshAllowedAt: this.nextAllowed(config, meta) });
    if (mode === 'cache-only') return slot.live;

    const now = this.clock.now();
    const stale = meta?.lastRefreshedAt == null || now - meta.lastRefreshedAt >= config.staleMs;
    if (mode === 'network-first' || stale) void this.refreshSlot(slot, config, mode === 'network-first');
    return slot.live;
  }

  /**
   * The manual refresh. Refused (no request) while the table's minimum interval since the last
   * attempt, successful or not, has not passed; the result then says when it will be accepted.
   */
  async refresh<T>(table: string, scopeId: string, fetcher: Fetcher<T>): Promise<CachedResult<T>> {
    const config = this.config(table);
    const slot = await this.slot<T>(table, scopeId, fetcher);
    return this.refreshSlot(slot, config, true);
  }

  /**
   * Changes the stored rows of a table and scope in place (rows to add or replace by `id`, ids to remove)
   * and the live result with them, without a request and without touching the refresh time. Used when the
   * server has accepted a write, so the cache matches it before the next refresh. Does nothing if the
   * cache was wiped meanwhile (sign-out, another user).
   */
  async applyRows<T extends { id: string }>(table: string, scopeId: string, changes: RowChanges & { upsert?: T[] }): Promise<void> {
    this.config(table);
    const generation = this.generation;
    await this.store.applyRows(table, scopeId, changes);
    if (generation !== this.generation) return;
    const slot = this.slots.get(`${table}\u0000${scopeId}`) as Slot<T> | undefined;
    if (!slot) return;
    const remove = new Set(changes.remove ?? []);
    const data = slot.value.data.filter((r) => !remove.has(r.id));
    for (const row of changes.upsert ?? []) {
      const at = data.findIndex((r) => r.id === row.id);
      if (at >= 0) data[at] = row;
      else data.push(row);
    }
    this.apply(slot, { data });
  }

  /** Re-reads every slot somebody is subscribed to that is stale (foreground and reconnect). */
  async refreshStale(): Promise<void> {
    const work: Promise<unknown>[] = [];
    for (const slot of this.slots.values()) {
      if (slot.listeners.size === 0) continue;
      const config = this.config(slot.table);
      const last = slot.value.lastRefreshedAt;
      if (last === null || this.clock.now() - last >= config.staleMs) work.push(this.refreshSlot(slot, config, false));
    }
    await Promise.all(work);
  }

  // ------------------------------------------------------------------------------------ internals

  private config(table: string): TableConfig {
    const c = this.registry[table];
    if (!c) throw new Error(`"${table}" is not a cacheable table: add it to the registry`);
    return c;
  }

  private async slot<T>(table: string, scopeId: string, fetcher: Fetcher<T>): Promise<Slot<T>> {
    if (this.userId === null) throw new Error('The cache has no user: call bindUser() after sign-in before reading');
    const key = `${table}\u0000${scopeId}`;
    let slot = this.slots.get(key) as Slot<T> | undefined;
    if (!slot) {
      slot = this.makeSlot<T>(table, scopeId, fetcher);
      this.slots.set(key, slot as Slot);
      await this.load(slot);
    } else {
      slot.fetcher = fetcher;
    }
    return slot;
  }

  private makeSlot<T>(table: string, scopeId: string, fetcher: Fetcher<T>): Slot<T> {
    const slot: Slot<T> = {
      table,
      scopeId,
      fetcher,
      value: { data: [], refreshing: false, lastRefreshedAt: null, error: null, offline: false, nextRefreshAllowedAt: null },
      listeners: new Set(),
      inflight: null,
      live: null as unknown as Live<T>,
    };
    slot.live = {
      get: () => slot.value,
      subscribe: (fn) => {
        slot.listeners.add(fn);
        return () => slot.listeners.delete(fn);
      },
      done: () => slot.inflight ?? Promise.resolve(slot.value),
    };
    return slot;
  }

  /** Puts what the store holds into the slot, once. */
  private async load<T>(slot: Slot<T>) {
    if (slot.value.lastRefreshedAt !== null || slot.value.data.length > 0) return;
    const [rows, meta] = await Promise.all([this.store.getRows(slot.table, slot.scopeId), this.store.getMeta(slot.table, slot.scopeId)]);
    this.apply(slot, {
      data: rows as T[],
      lastRefreshedAt: meta?.lastRefreshedAt ?? null,
      error: (meta?.lastError as LabelKey | null | undefined) ?? null,
      nextRefreshAllowedAt: this.nextAllowed(this.config(slot.table), meta),
    });
  }

  private nextAllowed(config: TableConfig, meta: MetaRecord | undefined): number | null {
    if (meta?.lastAttemptedAt == null) return null;
    const at = meta.lastAttemptedAt + config.minRefreshMs;
    return at > this.clock.now() ? at : null;
  }

  private apply<T>(slot: Slot<T>, patch: Partial<CachedResult<T>>) {
    slot.value = { ...slot.value, ...patch };
    for (const fn of [...slot.listeners]) fn(slot.value);
  }

  /** `explicit` ignores staleness (not the minimum interval): network-first reads and the refresh button. */
  private refreshSlot<T>(slot: Slot<T>, config: TableConfig, explicit: boolean): Promise<CachedResult<T>> {
    if (slot.inflight) return slot.inflight;
    const blocked = slot.value.nextRefreshAllowedAt;
    if (blocked !== null && blocked > this.clock.now()) return Promise.resolve(slot.value);

    if (!this.canFetch()) {
      this.apply(slot, { offline: true, refreshing: false });
      return Promise.resolve(slot.value);
    }
    if (!explicit) {
      const last = slot.value.lastRefreshedAt;
      if (last !== null && this.clock.now() - last < config.staleMs) return Promise.resolve(slot.value);
    }

    const run = this.fetchAndStore(slot, config).finally(() => {
      slot.inflight = null;
    });
    slot.inflight = run;
    return run;
  }

  private async fetchAndStore<T>(slot: Slot<T>, config: TableConfig): Promise<CachedResult<T>> {
    const generation = this.generation;
    const attemptedAt = this.clock.now();
    // Written before the request so a failing one still counts against the minimum interval.
    this.apply(slot, { refreshing: true, offline: false, nextRefreshAllowedAt: attemptedAt + config.minRefreshMs });
    const before = await this.store.getMeta(slot.table, slot.scopeId);
    await this.store.putMeta({
      table: slot.table, scopeId: slot.scopeId,
      lastRefreshedAt: before?.lastRefreshedAt ?? null, lastAttemptedAt: attemptedAt, lastError: before?.lastError ?? null,
    }).catch(() => undefined);

    let result: FetchResult<T>;
    try {
      result = await slot.fetcher();
    } catch {
      result = { ok: false, labelKey: 'shell.error.generic' as LabelKey };
    }

    if (generation !== this.generation) return slot.value; // signed out (or another user) meanwhile: write nothing

    if (!result.ok) {
      await this.store.putMeta({
        table: slot.table, scopeId: slot.scopeId,
        lastRefreshedAt: before?.lastRefreshedAt ?? null, lastAttemptedAt: attemptedAt, lastError: result.labelKey,
      }).catch(() => undefined);
      this.apply(slot, { refreshing: false, error: result.labelKey });
      return slot.value;
    }

    const refreshedAt = this.clock.now();
    const rows = result.value as unknown as { id: string }[];
    await this.store.replace({
      table: slot.table, scopeId: slot.scopeId, rows,
      meta: { table: slot.table, scopeId: slot.scopeId, lastRefreshedAt: refreshedAt, lastAttemptedAt: attemptedAt, lastError: null },
    }).catch(() => undefined);
    if (config.listsEvents) await this.pruneEventScopes(rows.map((r) => r.id)).catch(() => undefined);
    this.apply(slot, { data: result.value, refreshing: false, error: null, lastRefreshedAt: refreshedAt });
    return slot.value;
  }

  /** The person can no longer read an event that is not in the fresh list: all of its cached data goes. */
  private async pruneEventScopes(readableEventIds: string[]) {
    const keep = new Set(readableEventIds);
    const removed = new Set<string>();
    for (const [table, config] of Object.entries(this.registry)) {
      if (config.scope !== 'event') continue;
      const gone = (await this.store.listScopes(table)).filter((id) => !keep.has(id));
      if (gone.length) await this.store.removeScopes(table, gone);
      for (const id of gone) {
        this.slots.delete(`${table}\u0000${id}`);
        removed.add(id);
      }
    }
    // Writes still waiting to be sent for an event the person can no longer read are dropped with it.
    // (An event that never had a cached row has none: the outbox is written only for events that were opened.)
    const queued = (await this.store.listOutbox()).map((o) => o.scopeId).filter((id) => !keep.has(id));
    await this.store.removeOutboxScopes([...new Set([...removed, ...queued])]);
  }
}
