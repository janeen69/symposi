import 'fake-indexeddb/auto';
import type { LabelKey } from '@symposi/domain';
import { CachedReader, type FetchResult, type Fetcher } from './reader';
import type { Clock } from './clock';
import type { TableRegistry } from './registry';
import { CacheDb, DexieStore, type CacheStore } from './store';

// Test helpers only (imported by *.test.ts, not by index.ts).

export class FakeClock implements Clock {
  constructor(public t = 1_000_000) {}
  now() { return this.t; }
  advance(ms: number) { this.t += ms; }
}

export type Row = { id: string; name: string };

/** A fetcher whose answer and call count the test controls. `gate` holds the reply until released. */
export function fakeFetcher(initial: Row[] = []) {
  const state = {
    rows: initial,
    fail: null as LabelKey | null,
    throws: false,
    calls: 0,
    gate: null as Promise<void> | null,
  };
  const fetcher: Fetcher<Row> = async () => {
    state.calls++;
    if (state.gate) await state.gate;
    if (state.throws) throw new Error('network');
    const r: FetchResult<Row> = state.fail ? { ok: false, labelKey: state.fail } : { ok: true, value: state.rows };
    return r;
  };
  return { state, fetcher };
}

export function holdReplies(state: { gate: Promise<void> | null }) {
  let release!: () => void;
  state.gate = new Promise<void>((resolve) => { release = () => { state.gate = null; resolve(); }; });
  return release;
}

export const TEST_REGISTRY = {
  things: { scope: 'user', staleMs: 60_000, minRefreshMs: 30_000, manualRefresh: true, mode: 'cache-first', listsEvents: true },
  notes: { scope: 'event', staleMs: 120_000, minRefreshMs: 10_000, manualRefresh: false, mode: 'cache-first' },
  quick: { scope: 'user', staleMs: 5_000, minRefreshMs: 1_000, manualRefresh: true, mode: 'network-first' },
} as const satisfies TableRegistry;

let n = 0;
/** A fresh IndexedDB per call, so tests never share data. */
export function freshStore(): { store: DexieStore; db: CacheDb } {
  const db = new CacheDb(`test-${++n}-${Math.random()}`);
  return { store: new DexieStore(db), db };
}

export function makeReader(opts: { store?: CacheStore; online?: { value: boolean }; clock?: FakeClock } = {}) {
  const clock = opts.clock ?? new FakeClock();
  const online = opts.online ?? { value: true };
  const store = opts.store ?? freshStore().store;
  const reader = new CachedReader({ store, registry: TEST_REGISTRY, clock, canFetch: () => online.value });
  return { reader, clock, online, store };
}

