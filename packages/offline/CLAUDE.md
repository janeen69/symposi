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

- **Add a table** by adding an entry to `TABLES` in `src/registry.ts` (stale time, minimum interval, manual refresh, mode, scope). A table that is not there cannot be read. `registry.test.ts` checks every entry. An event's content is four tables (`faqGroups`, `faqEntries`, `venues`, `infoPages`) read and refreshed together by `CachedReads.eventContent` / `refreshEventContent` (`content.test.ts` proves pruning, sign-out and user change cover all four). An event's schedule is six tables (`tracks`, `rooms`, `sessionTypes`, `speakers`, `sessions`, `sessionSpeakers`, 10 minutes stale) read and refreshed together by `schedule` / `refreshSchedule` (`schedule.test.ts`). The `bookmarks` and `sessionFeedback` tables (the person's own, per event) are read and refreshed with them. Polls are three more per-event tables (`polls`, `pollOptions`, `pollVotes`, 1 minute stale, 30 s minimum interval), read and refreshed together by `polls` / `refreshPolls` (`polls.test.ts`). They are read-only on the device: votes are **not** an outbox kind. A vote is sent online only and, once the server accepts it, written to `pollVotes` with `reader.applyRows` (`CachedReads.recordPollVote`). Poll totals are never stored. Feedback is written by the outbox kind `feedback.submit` (key `feedback:<sessionId>`, idempotent upsert). A page reload while a first fetch is in flight leaves the table mid-attempt and the minimum interval then refuses another attempt for 30 s, so it shows loading until the next read or refresh after that.
- **Replace only.** A successful refresh deletes the scope's rows and writes the new ones in one transaction, so rows deleted or hidden on the server disappear. There is no delta sync (hard deletes and unpublishing leave no trace to pull); do not add `updated_at` cursors without tombstones.
- **Scopes never mix.** Every read names its scope (a user id or an event id). Event-scoped rows are removed when the person's event list no longer contains the event (`listsEvents`).
- **Whose data it is.** Call `bindUser(userId)` after sign-in (it empties a cache that belongs to someone else) and `clearAll()` on sign-out. A request in flight at that moment cannot write afterwards.
- **Time** comes from the injected `Clock`: the device clock only, never server timestamps.
- If IndexedDB cannot be used, `ResilientStore` falls back to memory: reads still return network data, with no persistent caching.
- **Dexie schema:** never edit a released version in `src/store.ts`; add `version(n+1).stores(...).upgrade(...)` (see the bump test in `store.test.ts`).
- Importing `dexie` in tests needs `fake-indexeddb/auto` loaded first (see `src/testing.ts`).

## The outbox (writes)

`Outbox` (`src/outbox.ts`) is the ordered queue of the attendee's writes. A write is stored in Dexie (`outbox` table, schema version 2) before any request, then sent one at a time, oldest first, for the signed-in person. It is generic: the app passes a **handler per `kind`** (built from a repository, so this package still knows no Supabase) and each handler returns `{ ok: true, apply? }`, `{ ok: false, labelKey }` (temporary: the write and everything behind it stays queued and is retried with a growing delay, 5 s up to 5 min) or `{ ok: false, labelKey, permanent: true }` (dropped, `onDropped` is called, later writes still go out).

- **Add a kind:** write the handler in `apps/attendee` (see `offline.providers.ts`), make the server write idempotent (a write can be sent twice if the app closes before the answer arrives), choose a `key` per thing written (`bookmark:<sessionId>`): enqueueing a write replaces an earlier queued one with the same key and person, so repeated taps send once. A write for a new kind of data also needs its cached table in `TABLES` if the screen reads it.
- **`apply`** is the change to make to the cached rows when the server accepted the write (`reader.applyRows`: rows in place, no request, `lastRefreshedAt` untouched), so the cache matches the server without waiting for a rate-limited refresh. Screens show the cached rows with the queued writes applied on top (see `BookmarkStore` in `packages/angular-core`).
- **Triggers:** a write being queued, `start(triggers)` (online and foreground, the same triggers as the refresh coordinator) and the retry timer. Nothing is sent while `canSend()` is false (offline or an expired session).
- **Clearing:** `clearAll()` and a user change empty the outbox with the rest; pruning an event (or any queued event the person can no longer read) removes its queued writes. An answer that arrives for a write that is no longer queued changes nothing. Sign-out therefore drops unsent writes on purpose (shared devices).
- `outbox.test.ts` proves order, merging, retry, drop, reload, sign-out and revoked access with a fake clock and a fake kind.

## Commands

- `npx nx test offline` (or `npm run test:unit`), `npx nx lint offline`, `npx nx typecheck offline`.
