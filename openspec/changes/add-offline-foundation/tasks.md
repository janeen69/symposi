# Tasks

Prerequisites in place: the app shell and sign-in change (archived), `provideSymposi()`, `SessionStore`, `ActiveEventStore`, the `NETWORK` token and the e2e setup. This change adds no tables, policies or migrations, so there are no database or pgTAP tasks; the existing pgTAP suite is re-run at the end to confirm nothing regressed.

## 1. Package setup (`packages/offline`)

- [x] 1.1 Add `dexie` and `fake-indexeddb` (dev) to `package.json` and generate `packages/offline` with Nx (tags `type:lib`, `scope:attendee`, `platform:browser`, path alias `@symposi/offline`); verify `npx nx lint offline` and `npx nx test offline` run
- [x] 1.2 Add lint boundaries so `apps/manage` and `packages/data-access` cannot import `@symposi/offline`, and `packages/offline` cannot import `@supabase/*`; verify a deliberate forbidden import in each direction is rejected
- [x] 1.3 Extend `npm run check:bundles` to fail when `dexie` appears in `dist/apps/manage`; verify it passes after a build of both apps and fails on a test fixture containing the string

## 2. Cache core (`packages/offline`)

- [x] 2.1 Implement the injectable `Clock` and the table registry (`myEvents`, `event`, `labels`) with `staleMs`, `minRefreshMs`, `manualRefresh`, `scope` and default `mode`; verify a unit test that every entry has all fields, `minRefreshMs <= staleMs`, and an unregistered table cannot be read
- [x] 2.2 Implement the Dexie database (`rows`, `meta`, `owner`, version 1 with an upgrade slot) and replace, read and clear operations; verify tests with `fake-indexeddb` for a wholesale replace in one transaction, a failed replace leaving rows unchanged, reads isolated by scope, and opening version 1 data after a simulated version bump
- [x] 2.3 Implement the reader (`read` with cache-first, network-first and cache-only; `refresh`; `CachedResult` signal; in-flight sharing per table and scope; `canFetch()` for offline or expired); verify tests for fresh (no request), stale (cached then refreshed, `refreshing` true then false), empty cache, network-first fallback with error, cache-only never calling the fetcher, and two simultaneous reads making one request
- [x] 2.4 Implement the minimum refresh interval using `lastAttemptedAt` written before the request; verify tests that a press at 10 s is refused with `nextRefreshAllowedAt`, that a failed attempt also blocks, and that a press after the interval fetches
- [x] 2.5 Implement ownership and clearing (`clearAll`, owner record check, per-event removal); verify tests that sign-out empties rows, meta and owner, that a different user clears the cache before the first read, and that removing event A leaves event B
- [x] 2.6 Implement degraded mode when Dexie cannot open or write, and a best-effort `navigator.storage.persist()`; verify a test where opening throws and reads still return fetcher data with no caching
- [x] 2.7 Implement `RefreshCoordinator` (tables in use, `visibilitychange`, reconnect via `NETWORK`); verify tests that only stale tables inside no interval refresh, once per trigger
- [x] 2.8 Document the package in `packages/offline/CLAUDE.md` (registry, how to add a table, the replace-only rule, what never to import); verify the files and commands it names exist

## 3. Labels (`packages/domain`)

- [x] 3.1 Add `shell.refresh.*` keys with English defaults (button, updating, updated, try again later, offline stale, failed) in `packages/domain/src/labels/shell.ts`; verify the registry self-check and the spec drift test (extended to `offline/data-cache` and `app-shell/event-entry`) pass, and fail when a key is removed

## 4. Angular glue (`packages/angular-core`)

- [x] 4.1 Add the `CACHED_READS` and `CACHE_LIFECYCLE` tokens in `packages/angular-core` (interfaces only; the default reads ask the repositories each time, and the attendee app provides the cache-backed ones in 5.3); verify a unit test that an app that provides nothing (manage) gets the plain repository behaviour
- [x] 4.2 Switch `eventListResolver` and `eventResolver` to the cached reader: cached data shown at once, no repository call while offline and expired, cached event name, theme and labels used offline; verify tests for list offline, event offline, empty cache offline (`shell.offline.title`) and recovery on reconnect
- [x] 4.3 Revocation reaches the screens: the reader removes an event's data when a successful refresh of the event list no longer contains it (2.5), so `eventResolver` reports not found for it; an offline or failed read changes nothing; verify with the resolver test for an address gone from the refreshed list and the reader tests for the offline and failed cases
- [x] 4.4 Call `clearAll()` on sign-out (including sign-out in another tab) and run the owner check on sign-in in `SessionStore`; verify tests with a fake cache for sign-out, tab sign-out and a user switch
- [x] 4.5 Update `packages/angular-core` docs and the root `CLAUDE.md` "Where things live" (`packages/offline` now exists); verify each documented command runs as written

## 5. UI (`packages/ui`) and attendee app

- [x] 5.1 Add presentation-only `RefreshIndicatorComponent` (progress bar from `refreshing`, last-updated text) and `RefreshButtonComponent` (disabled until `nextRefreshAllowedAt`), label-driven, with the labels passed in; verify component tests for each state and that no text is hard-coded
- [x] 5.2 Show the indicator on the event list, and the button where the table has `manualRefresh`; reset the state in `ionViewWillEnter()`; verify attendee unit tests, including that a stale list shows immediately and updates in place
- [x] 5.3 Provide the offline layer in `apps/attendee/src/app/app.config.ts`; verify `npx nx build attendee` and that `npm run check:bundles` still passes for both apps

## 6. End-to-end (`e2e`)

- [x] 6.1 Online then offline cold start: sign in, open the event, go offline, reload, and see the event list and event (name, label overrides) from the cache with no data requests; verify the test passes
- [x] 6.2 Stale refresh and rate limit: with a short stale time in the test build, a revisit shows cached data first then the fresh data; an organiser change is picked up on refresh; a second refresh inside the interval makes no request; verify the test passes
- [x] 6.3 Removal and revocation: a deleted row disappears after refresh; a revoked membership removes the event's data after the next online read; sign-out leaves an empty IndexedDB; and a second user on the same browser never sees the first user's data; verify the tests pass

## 7. Final checks

- [x] 7.1 Run `npx nx run-many -t build lint test typecheck`, `npm run check:bundles` after the build, `npm run db:test`, `npm run test:unit`, `npm run check:service-role`, `npm run test:integration` and `npm run test:e2e`; verify all pass and no `@supabase/*` import appears in `packages/offline`
- [x] 7.2 Run `npm run db:types` and confirm there is no diff (no schema change was made); run `openspec validate add-offline-foundation --strict` and verify it passes

## Workflow follow-up

- Archive the change after review.
- Next change: `add-attendee-event-home`, the first screens to use the cache for event content (FAQ, venues, info pages).
