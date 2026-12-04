# Design

## Context

See proposal.md. The schedule (add-schedule) is cached per event in six Dexie tables, read cache-first and refreshed replace-only. The offline reader (`packages/offline`) has no write path: `CacheStore` has `replace`, `putMeta` and clear methods, and the project design calls for an ordered outbox with device-generated ids and idempotent server writes. Writes go through supabase-js repositories, so RLS decides. Manage is online-only and is not touched.

## Goals / Non-Goals

**Goals:** a bookmark tap that works the same online and offline; a generic outbox that later features (polls, feedback) can reuse; no attendee's bookmarks readable by anyone else.

**Non-Goals:** counts, reminders, calendar export, conflict UI, sharing; a general sync engine (the outbox only pushes writes, reads stay replace-only).

## Decisions

### 1. Table `bookmarks`, natural key

`bookmarks(organisation_id, event_id, user_id, session_id, created_at)`, primary key `(user_id, session_id)`. The natural key makes add an upsert-ignore and remove a delete by key, both idempotent, so a replayed write is harmless and no row id has to be invented on the device. Foreign keys: `(organisation_id, event_id)` to `events` (cascade), `(event_id, session_id)` to `sessions (event_id, id)` (cascade), `user_id` to `auth.users` (cascade). Index on `(event_id, user_id)` and `organisation_id`. No `updated_at`: rows are never updated, so there is no update policy.

RLS (all `to authenticated`, `user_id = auth.uid()` throughout):
- select: own rows of an event the caller can see (`exists (select 1 from public.events e where e.id = event_id)`, as the caller).
- insert: own row, event visible, and the session readable by the caller (`exists (select 1 from public.sessions s where s.id = session_id and s.event_id = bookmarks.event_id)`, evaluated under the caller's RLS so a draft is refused). Organisers are not special: they may bookmark like anyone and read only their own.
- delete: own rows.
- No update policy. Organisers and service roles get no extra read.

A guard trigger sets nothing; `user_id` is checked by policy, and the insert uses `default auth.uid()` so the client need not send it. pgTAP covers every role, another event, another organisation, AAL1 and anonymous, and that cascades work.

Rejected: a surrogate `id` primary key (needs a unique `(user_id, session_id)` anyway and invites duplicates); storing bookmarks in a profile array (no foreign keys, no RLS per row).

### 2. Data path

supabase-js through `BookmarksRepository` (`list(eventId)`, `add(scope, sessionId)`, `remove(sessionId)`), returning `Result` with label keys like the other repositories. `add` is `upsert(..., { onConflict: 'user_id,session_id', ignoreDuplicates: true })`; `remove` deletes by `(user_id, session_id)` and reports success when nothing matched. No Edge Function, Drizzle runtime or `service_role`.

### 3. Outbox in `packages/offline`

Dexie version 2 adds an `outbox` table `{ seq (auto-increment), id (uuid from the device), userId, scopeId (event id), kind, key, payload, createdAt, attempts, lastError }`. Version 1 is not edited; the v2 upgrade only creates the table. `CacheStore` gains `enqueue`, `peek` (oldest for the bound user), `ack`/`drop`, `markAttempt`, `replaceByKey` and `removeScopes` for the outbox; the memory store implements the same for the fallback.

An `Outbox` class takes an injected map of **handlers** `kind -> (payload) => Promise<Result>`, like the reader takes fetchers, so the package knows nothing about Supabase. It drains one write at a time in `seq` order for the bound user. Outcomes: success removes the write; a temporary failure (offline, network error, 5xx, or `shell.error.generic`) stops the drain and schedules a retry with backoff capped at a few minutes; a permanent failure (`content.error.not_allowed` or a foreign-key refusal) drops that write and carries on. Triggers: enqueue, device online, app foreground (the existing `RefreshCoordinator` hooks), and a timer after a temporary failure. It does not run while `canFetch()` is false.

**Merging:** `key` is `bookmark:<sessionId>`. Enqueueing a write deletes earlier queued writes with the same key and user, so repeated taps leave one write whose final state is correct. Order across different keys is preserved.

**Acknowledgement updates the cache:** after a handler succeeds the outbox calls `reader.applyRows(table, scopeId, { upsert, remove })`, a new reader method that changes the stored rows and the live result without a request or a change to `lastRefreshedAt`. This is needed because a replace-only refresh is rate-limited (30 s) and would otherwise leave the cache behind the server.

**Cleanup:** `clearAll` and a user change empty the outbox (new `bindUser` rule); pruning an event removes its queued writes with its rows. A drain in flight when that happens cannot ack or apply afterwards (the reader's generation check is reused).

### 4. Effective bookmarks on the screen

`bookmarks` is a seventh cached event-scoped table (10 min stale, 30 s minimum interval, no manual refresh button of its own: it is read and refreshed with the schedule). The screen's set is computed as the cached rows with the queued writes for the event applied on top in order, so the toggle is correct before the server has answered and survives a refresh that lands first. A `BookmarkStore` in `angular-core` exposes `isBookmarked(sessionId)`, `toggle(sessionId)`, `pending(sessionId)` and the set, follows the open event like `ScheduleStore`, and empties when another event opens. `toggle` enqueues and updates the signal synchronously; it never awaits the network.

`CachedReads` gains `bookmarks(eventId)` and a `BookmarkWrites` port (`enqueue(kind, key, payload, eventId)`, `pendingFor(eventId)`, subscription). The network-only default in `angular-core` makes the writes direct (online) so manage code paths that never use it are unaffected; only the attendee app supplies the outbox-backed version.

### 5. Screens

A star toggle (native `button`, `aria-pressed`, labelled by `schedule.bookmark.add` / `.remove`) on schedule rows and the session screen. A "My schedule" toggle button on the schedule screen (`schedule.mine`) that filters the already-grouped days to bookmarked sessions; the existing day selector and track filter keep working and `schedule.mine_empty` covers none. A small text `schedule.bookmark.pending` shows on the session screen while its write is queued. Bookmarks of sessions that are not in the published schedule are ignored by the screens. No `innerHTML`. Lazy chunks only; no eager bundle growth beyond the store.

### 6. Offline and sync summary

Reads: cache-first. Writes: outbox, ordered, idempotent, replayed on reconnect and foreground. No Realtime channels, no Storage buckets.

## Risks / Trade-offs

- **Pending writes lost on sign-out** → deliberate for shared devices; documented. Mitigation: a quick best-effort drain before clearing is a possible later improvement.
- **A permanently refused write silently changes the screen** (e.g. session unpublished) → the outbox reports it and the cache is brought in line; no message is shown in this change.
- **Two devices, last action wins** → acceptable for a personal bookmark; the next refresh converges both.
- **Dexie schema bump** → version 2 only adds a table; a test opens a v1 database and checks rows and meta survive.
- **Backoff timers in tests** → tests use the injected `Clock`; Playwright uses the page clock.
- **Outbox is generic but only bookmarks use it** → the handler map and key merging are proven by unit tests with a fake kind, so the next feature does not need to change the engine.

## Migration Plan

New migration for the table and policies (generated by Drizzle, reviewed); no data to move. Rollback is dropping the table; the Dexie upgrade is additive.
