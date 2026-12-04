# packages/offline

The attendee app's local cache: Dexie (IndexedDB), a per-table policy registry and the cache-first reader. **Attendee only.** Manage never imports it (lint) and its bundle must not contain Dexie (`npm run check:bundles`).

No framework and no Supabase in here. The reader is handed a **fetcher** (a function returning `{ ok, value } | { ok: false, labelKey }`, the shape of a data-access `Result`), so it never builds queries and the repositories stay network-only. The Angular wiring (tokens, signals, the repository fetchers) lives in `packages/angular-core` and `apps/attendee`.

## How a read works

`reader.read(table, scopeId, fetcher, { mode? })` resolves once the cached rows are known and returns a `Live<CachedResult>`: `get()`, `subscribe()`, `done()` (types in `packages/domain/src/cache.ts`).

- fresh: cached rows, `refreshing: false`, no request.
- stale: cached rows at once, `refreshing: true`, rows replaced when the refresh lands.
- nothing cached: empty with `refreshing: true`; `lastRefreshedAt` is `null` until the first success.
- offline or expired session (`canFetch()` false): no request, `offline: true`.
- `reader.refresh(...)` is the manual refresh. Every request for a table and scope, automatic or manual, waits for `minRefreshMs` since the last **attempt** (failures count), so a failing server is never hammered.

## Rules

- **Add a table** by adding an entry to `TABLES` in `src/registry.ts` (stale time, minimum interval, manual refresh, mode, scope). A table that is not there cannot be read. `registry.test.ts` checks every entry. An event's content is four tables (`faqGroups`, `faqEntries`, `venues`, `infoPages`) read and refreshed together by `CachedReads.eventContent` / `refreshEventContent` (`content.test.ts` proves pruning, sign-out and user change cover all four). An event's schedule is six tables (`tracks`, `rooms`, `sessionTypes`, `speakers`, `sessions`, `sessionSpeakers`, 10 minutes stale) read and refreshed together by `schedule` / `refreshSchedule` (`schedule.test.ts`). A page reload while a first fetch is in flight leaves the table mid-attempt and the minimum interval then refuses another attempt for 30 s, so it shows loading until the next read or refresh after that.
- **Replace only.** A successful refresh deletes the scope's rows and writes the new ones in one transaction, so rows deleted or hidden on the server disappear. There is no delta sync (hard deletes and unpublishing leave no trace to pull); do not add `updated_at` cursors without tombstones.
- **Scopes never mix.** Every read names its scope (a user id or an event id). Event-scoped rows are removed when the person's event list no longer contains the event (`listsEvents`).
- **Whose data it is.** Call `bindUser(userId)` after sign-in (it empties a cache that belongs to someone else) and `clearAll()` on sign-out. A request in flight at that moment cannot write afterwards.
- **Time** comes from the injected `Clock`: the device clock only, never server timestamps.
- If IndexedDB cannot be used, `ResilientStore` falls back to memory: reads still return network data, with no persistent caching.
- **Dexie schema:** never edit a released version in `src/store.ts`; add `version(n+1).stores(...).upgrade(...)` (see the bump test in `store.test.ts`).
- Importing `dexie` in tests needs `fake-indexeddb/auto` loaded first (see `src/testing.ts`).

## Commands

- `npx nx test offline` (or `npm run test:unit`), `npx nx lint offline`, `npx nx typecheck offline`.
