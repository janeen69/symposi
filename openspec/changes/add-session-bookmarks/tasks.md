# Tasks

## 1. Database

- [ ] 1.1 Add the `bookmarks` table, composite foreign keys, indexes and RLS policies in `packages/db`, generate the migration and review the SQL. Verify: `npm run db:generate` reports no further changes and `npm run db:reset` applies it.
- [ ] 1.2 Write pgTAP tests for `bookmarks`: owner reads and writes own rows; another attendee, organiser owner, editor and viewer (AAL2) see none; another event and organisation; anonymous; AAL1; cannot act for another user; draft session refused; session of another event refused; idempotent add and remove; cascades on session, event and account deletion; unpublish then publish keeps the row. Verify: `npm run db:test` passes, including the RLS coverage test.

## 2. Domain and data-access

- [ ] 2.1 Add the label keys with English defaults (`schedule.bookmark.add|remove|pending`, `schedule.mine`, `schedule.mine_empty`) and update the label tests. Verify: `npx nx test domain`.
- [ ] 2.2 Add `BookmarksRepository` (list, idempotent add, idempotent remove, label-key errors, no request for bad input) and export it. Verify: unit tests in `packages/data-access`, plus a real-stack test in `tests/integration` for another attendee, an organiser and a draft session.

## 3. Offline

- [ ] 3.1 Add Dexie version 2 with an `outbox` table and the outbox methods on `CacheStore` (Dexie and memory stores); register `bookmarks` in the table registry. Verify: store tests, including that a version 1 database upgrades with its rows and meta intact.
- [ ] 3.2 Add `reader.applyRows` (change stored and live rows without a request or refresh time) and make `clearAll`, user change and event pruning also remove the outbox. Verify: reader and content-style tests for sign-out, user change, revoked access and a drain in flight.
- [ ] 3.3 Build the `Outbox`: handler map, one-at-a-time ordered drain, key merging, temporary versus permanent failures, backoff, triggers (enqueue, online, foreground), no run without a session or while offline. Verify: unit tests with a fake clock and a fake kind covering order, merge, retry, drop and reload.
- [ ] 3.4 Document the outbox and the `bookmarks` table in `packages/offline/CLAUDE.md`. Verify: the document names how to add a handler.

## 4. Angular wiring

- [ ] 4.1 Add `bookmarks` and a `BookmarkWrites` port to `CachedReads` (network-only default; the attendee app supplies the Dexie and outbox version in `offline.providers.ts`) and register the `add`/`remove` handlers from `BookmarksRepository`. Verify: tests for the default and for the attendee providers.
- [ ] 4.2 Build `BookmarkStore`: effective set (cache plus queued writes), synchronous toggle, pending state, reset on event change, late answers ignored. Verify: store tests for offline toggle, repeated taps, refresh landing first, event switch and a refused write.

## 5. Attendee UI

- [ ] 5.1 Add the bookmark toggle to schedule rows and the session screen, with the pending text. Verify: component tests (online, offline, remove, other event, accessible name and pressed state).
- [ ] 5.2 Add the My schedule filter to the schedule screen (by day, empty state, with the track filter, offline). Verify: component tests.
- [ ] 5.3 Confirm no `innerHTML` or `bypassSecurityTrust*` was added and the attendee initial bundle did not grow beyond the store. Verify: `npx nx build attendee` and `npm run check:bundles`.

## 6. End to end and integration

- [ ] 6.1 Playwright: bookmark online and see it on the server; bookmark offline, reconnect and see it sent in order; My schedule offline; another attendee and an organiser cannot see it; sign-out drops unsent writes (page clock for time). Verify: `npm run test:e2e`.
- [ ] 6.2 Update existing e2e and component tests affected by the new toggle. Verify: `npm run test:e2e` and `npx nx run-many -t test`.

## 7. Wrap-up

- [ ] 7.1 Update `CLAUDE.md` "Where things live" (repository, store, outbox) and `openspec/config.yaml` decisions if they changed. Verify: docs match the code.
- [ ] 7.2 Run lint, unit, pgTAP, integration and Playwright tests, `npx nx run-many -t build lint test typecheck`, `npm run check:service-role`, `npm run check:bundles`; regenerate DB types (expect the new table only); run `openspec validate add-session-bookmarks --strict`. Verify: all pass.
