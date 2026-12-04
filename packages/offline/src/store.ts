import Dexie, { type DexieOptions, type Table } from 'dexie';

/** One stored row. `seq` keeps the order the server returned them in. */
export type RowRecord = { table: string; scopeId: string; id: string; seq: number; data: unknown };
export type MetaRecord = { table: string; scopeId: string; lastRefreshedAt: number | null; lastAttemptedAt: number | null; lastError: string | null };
export type OwnerRecord = { key: 'owner'; userId: string };

export type Replacement = { table: string; scopeId: string; rows: { id: string }[]; meta: MetaRecord };

/** Where cached rows live. The Dexie store is the real one; the memory store is the fallback when IndexedDB is unavailable. */
export interface CacheStore {
  getRows(table: string, scopeId: string): Promise<unknown[]>;
  getMeta(table: string, scopeId: string): Promise<MetaRecord | undefined>;
  putMeta(meta: MetaRecord): Promise<void>;
  /** Swaps every row of the table and scope for the new ones, and writes the meta, as one step: it all happens or none of it. */
  replace(r: Replacement): Promise<void>;
  listScopes(table: string): Promise<string[]>;
  /** Removes the rows and meta of the table's scopes. */
  removeScopes(table: string, scopeIds: string[]): Promise<void>;
  getOwner(): Promise<string | null>;
  setOwner(userId: string): Promise<void>;
  /** Everything: rows, meta and owner. */
  clearAll(): Promise<void>;
}

export const DB_NAME = 'symposi-cache';

/** Version 1. Later versions add `.version(n).stores(...).upgrade(...)` here; never edit a released version. */
export class CacheDb extends Dexie {
  rows!: Table<RowRecord, [string, string, string]>;
  meta!: Table<MetaRecord, [string, string]>;
  owner!: Table<OwnerRecord, string>;

  /** `options` lets a test hand Dexie its own IndexedDB (fake-indexeddb) instead of the global one. */
  constructor(name = DB_NAME, options?: DexieOptions) {
    super(name, options);
    this.version(1).stores({
      rows: '[table+scopeId+id], [table+scopeId]',
      meta: '[table+scopeId], table',
      owner: 'key',
    });
  }
}

export class DexieStore implements CacheStore {
  constructor(private readonly db: CacheDb) {}

  async getRows(table: string, scopeId: string): Promise<unknown[]> {
    const rows = await this.db.rows.where('[table+scopeId]').equals([table, scopeId]).toArray();
    return rows.sort((a, b) => a.seq - b.seq).map((r) => r.data);
  }
  getMeta(table: string, scopeId: string) {
    return this.db.meta.get([table, scopeId]);
  }
  async putMeta(meta: MetaRecord) {
    await this.db.meta.put(meta);
  }
  async replace({ table, scopeId, rows, meta }: Replacement) {
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      await this.db.rows.where('[table+scopeId]').equals([table, scopeId]).delete();
      await this.db.rows.bulkPut(rows.map((data, seq) => ({ table, scopeId, id: data.id, seq, data })));
      await this.db.meta.put(meta);
    });
  }
  async listScopes(table: string) {
    const metas = await this.db.meta.where('table').equals(table).toArray();
    return metas.map((m) => m.scopeId);
  }
  async removeScopes(table: string, scopeIds: string[]) {
    await this.db.transaction('rw', this.db.rows, this.db.meta, async () => {
      for (const scopeId of scopeIds) {
        await this.db.rows.where('[table+scopeId]').equals([table, scopeId]).delete();
        await this.db.meta.delete([table, scopeId]);
      }
    });
  }
  async getOwner() {
    return (await this.db.owner.get('owner'))?.userId ?? null;
  }
  async setOwner(userId: string) {
    await this.db.owner.put({ key: 'owner', userId });
  }
  async clearAll() {
    await this.db.transaction('rw', this.db.rows, this.db.meta, this.db.owner, async () => {
      await this.db.rows.clear();
      await this.db.meta.clear();
      await this.db.owner.clear();
    });
  }
}

/** Holds everything in memory for the life of the page. Used when IndexedDB cannot be opened or written. */
export class MemoryStore implements CacheStore {
  private rows = new Map<string, unknown[]>();
  private metas = new Map<string, MetaRecord>();
  private owner: string | null = null;
  private static key = (table: string, scopeId: string) => `${table}\u0000${scopeId}`;

  async getRows(table: string, scopeId: string) {
    return [...(this.rows.get(MemoryStore.key(table, scopeId)) ?? [])];
  }
  async getMeta(table: string, scopeId: string) {
    return this.metas.get(MemoryStore.key(table, scopeId));
  }
  async putMeta(meta: MetaRecord) {
    this.metas.set(MemoryStore.key(meta.table, meta.scopeId), meta);
  }
  async replace({ table, scopeId, rows, meta }: Replacement) {
    this.rows.set(MemoryStore.key(table, scopeId), [...rows]);
    this.metas.set(MemoryStore.key(table, scopeId), meta);
  }
  async listScopes(table: string) {
    return [...this.metas.values()].filter((m) => m.table === table).map((m) => m.scopeId);
  }
  async removeScopes(table: string, scopeIds: string[]) {
    for (const s of scopeIds) {
      this.rows.delete(MemoryStore.key(table, s));
      this.metas.delete(MemoryStore.key(table, s));
    }
  }
  async getOwner() {
    return this.owner;
  }
  async setOwner(userId: string) {
    this.owner = userId;
  }
  async clearAll() {
    this.rows.clear();
    this.metas.clear();
    this.owner = null;
  }
}

/**
 * Uses the primary store until it throws once (IndexedDB blocked, quota, private mode), then the
 * fallback for good, so a broken database degrades to reads that still work without persistent caching.
 */
export class ResilientStore implements CacheStore {
  degraded = false;
  constructor(private readonly primary: CacheStore, private readonly fallback: CacheStore = new MemoryStore()) {}

  private async run<T>(op: (s: CacheStore) => Promise<T>): Promise<T> {
    if (!this.degraded) {
      try {
        return await op(this.primary);
      } catch {
        this.degraded = true;
      }
    }
    return op(this.fallback);
  }
  getRows(t: string, s: string) { return this.run((x) => x.getRows(t, s)); }
  getMeta(t: string, s: string) { return this.run((x) => x.getMeta(t, s)); }
  putMeta(m: MetaRecord) { return this.run((x) => x.putMeta(m)); }
  replace(r: Replacement) { return this.run((x) => x.replace(r)); }
  listScopes(t: string) { return this.run((x) => x.listScopes(t)); }
  removeScopes(t: string, s: string[]) { return this.run((x) => x.removeScopes(t, s)); }
  getOwner() { return this.run((x) => x.getOwner()); }
  setOwner(u: string) { return this.run((x) => x.setOwner(u)); }
  clearAll() { return this.run((x) => x.clearAll()); }
}
