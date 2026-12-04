# Proposal

## Why

The attendee app is meant to be offline-first and to spend as little network as it can, but today every screen asks Supabase directly: the event list, the event and its label overrides are re-fetched on each visit, and a cold start offline shows nothing. Every later attendee feature (event home, schedule, bookmarks) needs one shared way to read data from a local cache, so this has to exist before them.

## What Changes

One capability: **attendee reads are served from a local cache, refreshed only when stale**.

- New `packages/offline` (attendee only): a Dexie database, a per-table policy registry and a cache-first reader.
- Each cached table declares a **stale time** and a **minimum refresh interval**. Cache metadata records `lastRefreshedAt` and `lastAttemptedAt` per table and scope.
- A read returns the cached rows at once, plus a `refreshing` flag saying whether a network refresh is under way, so the UI can show a loading bar. A read mode per call (`cache-first`, `network-first`, `cache-only`) has a per-table default.
- A manual refresh for tables that opt in. It is refused inside the minimum refresh interval (default 30 s) and shares any request already in flight.
- Refresh on app foreground and on reconnect, for stale tables only.
- Sync strategy is **full replace per scope** (one event, or one person's event list). Delta sync is not built.
- Local data is cleared on sign-out, on a change of user, and when a membership is found revoked.
- The first tables cached are the ones the shell already reads: the person's event list, the event itself and its label overrides. The attendee shell uses the cached reader, so `/e/{slug}` opens offline from a cold start.
- `packages/data-access` is unchanged and stays network-only; manage keeps using it directly.

## Capabilities

### New Capabilities
- `offline/data-cache`: how attendee data is cached on the device, when it is considered stale, how refreshes are rate-limited, what a read reports to the UI, and when local data is removed.

### Modified Capabilities
- `app-shell/event-entry`: the event list and event load from the cache when offline (today the list is empty offline after a cold start). Specified as a delta.

## Impact

- **Apps:** `apps/attendee` (provides the cached repositories, shows refresh state). `apps/manage` is unaffected and must not bundle Dexie (`check:bundles` extended).
- **Packages:** new `packages/offline` (tag `scope:attendee`, `platform:browser`); `packages/angular-core` (cache-aware event list, event resolver and sign-out hook); `packages/domain` (refresh-state label keys); `packages/ui` (a presentation-only refresh indicator and button).
- **Dependencies:** `dexie`; `fake-indexeddb` for tests.
- **Database:** none. No schema, policy or Storage change.

## Non-goals

- The outbox and offline writes (arrive with the first write feature, bookmarks).
- Delta sync, tombstones and per-row `updated_at` cursors. Hard deletes and unpublishing cannot be seen by a delta pull today, so each table would need a schema change first.
- Image pre-caching and Storage buckets.
- Realtime subscriptions.
- Caching event content (FAQ, venues, info pages) in the UI. The policy registry is ready for it; the screens come with `add-attendee-event-home`.
- Service-worker app shell changes (already covered).

## Open decisions and assumptions

- **Assumption:** full replace per scope is the only strategy for now. `config.yaml` says `last_modified` may select records to pull; that stays a future per-table option.
- **Assumption:** stale and refresh timing use the device clock only. Server timestamps are never compared with it.
- **Assumption:** polls and similar fast-changing tables will opt in to a manual refresh button later through their registry entry; no poll code is written here.

## Security and privacy

- The cache holds only rows the signed-in person could already read, namespaced by user and event. Nothing is cached before sign-in.
- Sign-out clears the whole database. If the stored user differs from the signed-in user, it is cleared before any read.
- A revoked membership is discovered only by a successful online read; that read replaces the event's rows and removes its namespace if the event is no longer readable.
- The cache is a convenience and never a source of authorisation: RLS still decides every network read.
- Nothing personal is added beyond rows already delivered to this device.

## Private platform repo

- None. Provisioning and revocation need no change; revocation reaches a device on its next successful read.
