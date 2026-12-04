import Dexie, { type DexieOptions, type Table } from 'dexie';

/** One stored row. `seq` keeps the order the server returned them in. */
export type RowRecord = { table: string; scopeId: string; id: string; seq: number; data: unknown };
export type MetaRecord = { table: string; scopeId: string; lastRefreshedAt: number | null; lastAttemptedAt: number | null; lastError: string | null };
export type OwnerRecord = { key: 'owner'; userId: string };
/**
 * One queued write. `seq` is assigned by the store and gives the send order. `key` names the thing written
 * (for example `bookmark:<sessionId>`): a later write with the same key replaces an earlier queued one.
 */
export type OutboxRecord = {
  seq?: number;
  id: string;
  userId: string;
  scopeId: string;
  kind: string;
  key: string;
  payload: unknown;
  createdAt: number;
  attempts: number;
  lastError: string | null;
};
/** Row changes to apply to a cached table without fetching: rows to add or replace (by `id`) and ids to remove. */
export type RowChanges = { upsert?: { id: string }[]; remove?: string[] };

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
  /** Adds or removes rows of a cached table and scope in place; the meta (and so the refresh time) is left alone. */
  applyRows(table: string, scopeId: string, changes: RowChanges): Promise<void>;
  /** Queues a write after the existing ones, first removing any queued write with the same user and key. Returns its `seq`. */
  enqueue(op: Omit<OutboxRecord, 'seq'>): Promise<number>;
  /** Every queued write, oldest first. */
  listOutbox(): Promise<OutboxRecord[]>;
  /** Replaces a queued write by `seq` (to record an attempt); does nothing if it is gone. */
  updateOutbox(record: OutboxRecord): Promise<void>;
  removeOutbox(seq: number): Promise<void>;
  /** Removes the queued writes of these scopes (events). */
  removeOutboxScopes(scopeIds: string[]): Promise<void>;
  /** Everything: rows, meta, queued writes and owner. */
  clearAll(): Promise<void>;
}

export const DB_NAME = 'symposi-cache';

/** Version 1. Later versions add `.version(n).stores(...).upgrade(...)` here; never edit a released version. */
export class CacheDb extends Dexie {
  rows!: Table<RowRecord, [string, string, string]>;
  meta!: Table<MetaRecord, [string, string]>;
  owner!: Table<OwnerRecord, string>;
  outbox!: Table<OutboxRecord, number>;

  /** `options` lets a test hand Dexie its own IndexedDB (fake-indexeddb) instead of the global one. */
  constructor(name = DB_NAME, options?: DexieOptions) {
    super(name, options);
    this.version(1).stores({
      rows: '[table+scopeId+id], [table+scopeId]',
      meta: '[table+scopeId], table',
      owner: 'key',
    });
    // Version 2 only adds the outbox of queued writes; nothing stored by version 1 changes.
    this.version(2).stores({ outbox: '++seq, id, scopeId, [userId+key]' });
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
  async applyRows(table: string, scopeId: string, { upsert = [], remove = [] }: RowChanges) {
    await this.db.transaction('rw', this.db.rows, async () => {
      const mine = this.db.rows.where('[table+scopeId]').equals([table, scopeId]);
      const existing = new Map((await mine.toArray()).map((r) => [r.id, r]));
      let next = Math.max(-1, ...[...existing.values()].map((r) => r.seq)) + 1;
      for (const id of remove) await this.db.rows.delete([table, scopeId, id]);
      for (const data of upsert) {
        const seq = existing.get(data.id)?.seq ?? next++;
        await this.db.rows.put({ table, scopeId, id: data.id, seq, data });
      }
    });
  }
  async enqueue(op: Omit<OutboxRecord, 'seq'>) {
    return this.db.transaction('rw', this.db.outbox, async () => {
      await this.db.outbox.where('[userId+key]').equals([op.userId, op.key]).delete();
      return (await this.db.outbox.add(op as OutboxRecord)) as number;
    });
  }
  async listOutbox() {
    return this.db.outbox.orderBy('seq').toArray();
  }
  async updateOutbox(record: OutboxRecord) {
    if (record.seq === undefined) return;
    await this.db.transaction('rw', this.db.outbox, async () => {
      if (await this.db.outbox.get(record.seq as number)) await this.db.outbox.put(record);
    });
  }
  async removeOutbox(seq: number) {
    await this.db.outbox.delete(seq);
  }
  async removeOutboxScopes(scopeIds: string[]) {
    if (scopeIds.length) await this.db.outbox.where('scopeId').anyOf(scopeIds).delete();
  }
  async getOwner() {
    return (await this.db.owner.get('owner'))?.userId ?? null;
  }
  async setOwner(userId: string) {
    await this.db.owner.put({ key: 'owner', userId });
  }
  async clearAll() {
    await this.db.transaction('rw', this.db.rows, this.db.meta, this.db.owner, this.db.outbox, async () => {
      await this.db.rows.clear();
      await this.db.meta.clear();
      await this.db.owner.clear();
      await this.db.outbox.clear();
    });
  }
}

/** Holds everything in memory for the life of the page. Used when IndexedDB cannot be opened or written. */
export class MemoryStore implements CacheStore {
  private rows = new Map<string, unknown[]>();
  private metas = new Map<string, MetaRecord>();
  private owner: string | null = null;
  private queue: OutboxRecord[] = [];
  private nextSeq = 1;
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
  async applyRows(table: string, scopeId: string, { upsert = [], remove = [] }: RowChanges) {
    const key = MemoryStore.key(table, scopeId);
    let rows = (this.rows.get(key) ?? []) as { id: string }[];
    rows = rows.filter((r) => !remove.includes(r.id));
    for (const data of upsert) {
      const at = rows.findIndex((r) => r.id === data.id);
      if (at >= 0) rows[at] = data;
      else rows.push(data);
    }
    this.rows.set(key, rows);
  }
  async enqueue(op: Omit<OutboxRecord, 'seq'>) {
    this.queue = this.queue.filter((q) => !(q.userId === op.userId && q.key === op.key));
    const seq = this.nextSeq++;
    this.queue.push({ ...op, seq });
    return seq;
  }
  async listOutbox() {
    return this.queue.map((q) => ({ ...q }));
  }
  async updateOutbox(record: OutboxRecord) {
    const at = this.queue.findIndex((q) => q.seq === record.seq);
    if (at >= 0) this.queue[at] = { ...record };
  }
  async removeOutbox(seq: number) {
    this.queue = this.queue.filter((q) => q.seq !== seq);
  }
  async removeOutboxScopes(scopeIds: string[]) {
    this.queue = this.queue.filter((q) => !scopeIds.includes(q.scopeId));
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
    this.queue = [];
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
  applyRows(t: string, s: string, c: RowChanges) { return this.run((x) => x.applyRows(t, s, c)); }
  enqueue(op: Omit<OutboxRecord, 'seq'>) { return this.run((x) => x.enqueue(op)); }
  listOutbox() { return this.run((x) => x.listOutbox()); }
  updateOutbox(r: OutboxRecord) { return this.run((x) => x.updateOutbox(r)); }
  removeOutbox(seq: number) { return this.run((x) => x.removeOutbox(seq)); }
  removeOutboxScopes(s: string[]) { return this.run((x) => x.removeOutboxScopes(s)); }
  clearAll() { return this.run((x) => x.clearAll()); }
}
