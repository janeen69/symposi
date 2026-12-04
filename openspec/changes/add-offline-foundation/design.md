# Design

## Context

- Both apps read through `packages/data-access` repositories injected by `provideSymposi()`. The attendee shell reads `EventsRepository` (list, by slug, memberships) and `LabelsRepository` on every visit. Content repositories exist but no attendee screen uses them yet.
- `SessionStore` already makes no data call while the token is expired and offline, and `NETWORK` abstracts `navigator.onLine` for tests. `ActiveEventStore` holds exactly one event.
- Content tables hard-delete, and unpublishing hides rows through RLS, so a pull of rows with `updated_at` after a cursor cannot see removals. `content-repository.ts` already treats an event's content as a set an offline client replaces wholesale.
- `config.yaml` requires stale times per table, a last-modified notion, clearing on sign-out and revocation, and namespacing by `event_id`.

See proposal.md for scope.

## Goals / Non-Goals

**Goals:**
- One cache-first reader with a registry, so each later table adds an entry, not new sync code.
- Correct under revocation, user change and unavailable storage.
- Fully testable without a browser clock or IndexedDB (injected clock, `fake-indexeddb`).

**Non-Goals:**
- No outbox, delta sync, Realtime or image caching. No database change.

## Decisions

### 1. Layering: wrap the repositories, do not change them

```
component --> cached reader (packages/offline) --> Dexie
                    |  (miss / stale)
                    +--> data-access repository --> supabase-js (RLS)
```

`data-access` stays network-only and keeps its tests. `packages/offline` takes a fetcher per table (a function returning `Result<Row[]>`), so it never imports `@supabase/*` and never builds queries. `angular-core` provides the cached reader tokens in the attendee app only; manage keeps the plain repositories. Tags: `scope:attendee`; lint forbids `apps/manage` importing it, and `check:bundles` fails if `dexie` appears in `dist/apps/manage`.

Alternative: put caching inside each repository. Rejected: it would drag Dexie into manage and mix network and storage concerns.

### 2. Table registry

```
TABLES = {
  myEvents:  { scope: 'user',  staleMs: 10 min, minRefreshMs: 30 s, manualRefresh: true,  mode: 'cache-first' },
  event:     { scope: 'event', staleMs:  1 h,   minRefreshMs: 30 s, manualRefresh: false, mode: 'cache-first' },
  labels:    { scope: 'event', staleMs:  1 h,   minRefreshMs: 30 s, manualRefresh: false, mode: 'cache-first' },
}
```

Values are starting points, kept in one file in `packages/offline` with a unit test that every table has all fields and sane relationships (`minRefreshMs <= staleMs`). Future tables (polls: short stale time, `manualRefresh: true`) add an entry.

### 3. Dexie schema

- `rows`: compound key `[table+scopeId+id]`, with the row JSON. Index `[table+scopeId]` for replace and read.
- `meta`: key `[table+scopeId]` with `lastRefreshedAt`, `lastAttemptedAt`, `lastError`.
- `owner`: single record `{ userId }`.
- `scopeId` is the event id for event-scoped tables and the user id for user-scoped ones. Every read names its scope, so one event's rows are never returned for another.
- The database name is fixed; the owner record, not the name, guards user changes, because the name would otherwise need the user id before sign-in is known.
- Dexie versions are declared from day one with an upgrade function slot and a test that opens version 1 data.

### 4. Reader contract

`reader.read(table, scope, { mode?, force? })` returns a `CachedResult<T>` held in a signal:

```
{ data: T[], refreshing: boolean, lastRefreshedAt: number|null, error: LabelKey|null, nextRefreshAllowedAt: number|null }
```

- Cache-first: emit cached data at once; if stale and online, set `refreshing`, fetch, write, emit again.
- Network-first: fetch; on failure emit cached data with `error`.
- Cache-only: never fetch.
- `refresh(table, scope)` is the manual path: refused (no request) when `now < lastAttemptedAt + minRefreshMs`.
- In-flight requests are keyed by `table+scope`; later callers attach to the same promise. The interval check and `lastAttemptedAt` write happen before the request so a failure still counts.
- Offline or expired token: no fetch; `refreshing` false; the existing `SessionStore` condition is reused through `NETWORK` and a `canFetch()` callback.
- All time comes from an injected `Clock`.

### 5. Refresh is a wholesale replace

One Dexie transaction deletes `[table+scopeId]` rows and writes the fetched rows plus `meta`. On a failed fetch nothing in `rows` changes and only `lastAttemptedAt`/`lastError` are written. This is the only strategy built; the registry leaves room for a `delta` field later (needs tombstones, so a schema change).

### 6. Revocation and user change

- `SessionStore` signed-out transition calls `cache.clearAll()` (delete the database contents).
- On signed-in, the reader compares `owner.userId` with the session user; a mismatch clears everything before any read, then writes the new owner.
- `eventResolver`: a successful online read that returns no event for a previously cached event id removes that event's namespace. A failed or offline read changes nothing.
- A revoked person is therefore blocked only after the next successful online read; this is stated in the spec and accepted.

### 7. Triggers

A small `RefreshCoordinator` tracks tables currently in use (readers register and unregister), and on `visibilitychange` (visible) and `NETWORK.onOnline` re-reads those that are stale. It respects the minimum interval.

### 8. Storage failure

Opening or writing Dexie is wrapped; on failure the reader sets a `degraded` flag and reads through to the fetcher with no caching. `navigator.storage.persist()` is requested once after sign-in, best effort.

### 9. UI and labels

`packages/ui` gains a presentation-only refresh indicator (progress bar bound to `refreshing`) and a refresh button that is disabled until `nextRefreshAllowedAt`. Label keys with English defaults go in `packages/domain` (`shell.refresh.*`: button, updating, updated, try-again-later, offline-stale). `shell.offline.title` is reused for the offline state.

### 10. Data paths

All network reads remain supabase-js under RLS through the existing repositories. No server-side Drizzle, Edge Function, Realtime channel or Storage bucket is added; there is no caller role to re-check. The cache is never trusted for authorisation.

## Risks / Trade-offs

- [Revoked access stays readable offline until the next online read] → Documented; cleared on the first successful read, on sign-out and on user change.
- [Full replace costs more bytes than delta for big tables] → Acceptable for events, labels and content; per-table `delta` is a planned extension once tombstones exist.
- [Device clock wrong or changed] → Only relative timing is affected: a clock moved back can delay a refresh until the stale time passes; a clock moved forward causes extra refreshes. The minimum interval still bounds request rate for forward jumps within a session.
- [IndexedDB eviction on iOS] → `persist()` requested; the app falls back to the network when empty.
- [Dexie schema changes in a PWA are hard to roll back] → Versioned from the start with a migration test.

## Migration Plan

No data migration: nothing is cached today. The change is additive in the attendee app; roll back by reverting to the plain repositories, and `clearAll()` runs on sign-out regardless.

## Open Questions

- Starting stale times and the 30 s interval are tuning values and can change without touching the specs.
