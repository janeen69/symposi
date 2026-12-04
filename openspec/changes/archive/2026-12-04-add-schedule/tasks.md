## 1. Database

- [x] 1.1 Add Drizzle schema for `tracks`, `rooms`, `session_types`, `speakers`, `sessions` and `session_speakers` (tenant columns, composite foreign keys with `set null` on lists, checks, unique name indexes, `(event_id, start_at)` index, RLS policies) and export them from `packages/db/src/schema/index.ts`. Verify: `npm run db:generate` produces SQL that matches the design table.
- [x] 1.2 Add a migration giving `venues` a `unique (event_id, id)` index, and a hand-written migration (`--custom`) with the guard and `set_updated_at` triggers for the new tables and the `set_session_speakers` function (invoker, empty search path, execute for `authenticated` only). Verify: `npm run db:reset` applies cleanly and `npm run db:generate` then reports "No schema changes".

## 2. Database tests (pgTAP)

- [x] 2.1 Extend the fixtures and write isolation tests for `tracks`, `rooms` and `session_types`: unique names (case and whitespace), limits, room venue of another event refused, delete keeps sessions, read by attendee/other event/other organisation, writes denied for attendee, speaker role, viewer, AAL1 and anonymous. Verify: `npm run db:test`.
- [x] 2.2 Write tests for `speakers`, `sessions` and `session_speakers`: constraints (end after start, limits), cross-event references refused, draft hidden from attendees, unpublish at once, viewer reads all and writes none, speaker role writes nothing, link visible only when session and speaker are, `updated_by` recorded, move refused, cascade with the event. Verify: `npm run db:test`.
- [x] 2.3 Test `set_session_speakers`: replaces atomically and in order, fails whole on another event's speaker, denied for non-editors, anonymous and AAL1. Verify: `npm run db:test`; the RLS coverage test still passes.

## 3. Domain

- [x] 3.1 Add `SCHEDULE_LIMITS` and `validateScheduleFields` (five kinds, end after start) with unit tests. Verify: `npx nx test domain`.
- [x] 3.2 Add the time helpers (`zonedLocalToUtc`, `utcToZonedLocal`, `formatInZone`, `dayKeyInZone`) with tests for summer and winter offsets, the spring gap (rejected), the autumn overlap (first occurrence), midnight crossing and a non-whole-hour zone. Verify: `npx nx test domain`.
- [x] 3.3 Register the label keys with English defaults: `schedule.*`, `manage.nav.sessions|speakers|lists`, `manage.sessions.*`, `manage.speakers.*`, `manage.lists.*` and `content.error.bad_time`; the Wording list shows the `schedule.*` keys and none of the organiser ones. Verify: `npx nx test domain`.

## 4. Data access

- [x] 4.1 Add `ScheduleRepository` (lists, speakers, sessions: create, update, delete, publish, reorder lists, `setSessionSpeakers`, `listSchedule` all-or-nothing) with label-key errors and validation before requests, exported from `packages/data-access`. Verify: `npx nx test data-access`, including mapped duplicate, not-allowed and bad-time errors and no raw database text.
- [x] 4.2 Add integration tests of the repository against the real stack (editor writes, attendee reads published only, atomic speaker replace). Verify: `npm run test:integration`.

## 5. Offline and shared Angular code

- [x] 5.1 Add the six tables to the `packages/offline` registry and extend its tests (registry soundness, pruning, sign-out and user change clear all six). Verify: `npx nx test offline`.
- [x] 5.2 Add `schedule` / `refreshSchedule` to `CachedReads` (network-only default; the attendee app supplies the cached version) and a `ScheduleStore` that follows the open event, with tests including switching events and late answers for a closed event. Verify: `npx nx test angular-core`.
- [x] 5.3 Add `ScheduleEditorStore` (read all, one write at a time, no request offline, re-read after success, reset on event change) with tests like those of `ContentEditorStore`. Verify: `npx nx test angular-core`.

## 6. Manage app

- [x] 6.1 Add the menu entries (icons registered with `addIcons`) and lazy routes `sessions`, `sessions/new`, `sessions/:id`, `speakers`, `lists`; update the route and menu tests. Verify: `npx nx test manage`.
- [x] 6.2 Build the Schedule lists screen (tracks, rooms with optional venue, session types): create, rename, reorder, delete with the count of sessions affected. Verify: component tests (populated, empty, viewer read-only, validation by label key, failed save keeps text, double submit sends one request).
- [x] 6.3 Build the Speakers screen: create, edit with biography count and preview, publish, delete naming the sessions affected. Verify: component tests as above, plus hostile text stays literal.
- [x] 6.4 Build the Sessions list (by day in the event zone) and editor (title, abstract with count and preview, event-zone start and end, room, track, type, ordered speakers, publish, delete with confirmation). Verify: component tests including end before start, the stored UTC value of a London summer time, only this event's lists in the pickers, speakers saved in order, not-found for another event's id.
- [x] 6.5 Hide edit controls for viewers and show `shell.offline.title` offline across the three screens. Verify: component tests; no `innerHTML` or `bypassSecurityTrust*` in the new code; `npx nx build manage` stays within budget.

## 7. Attendee app

- [x] 7.1 Provide the cached schedule read in `apps/attendee` (Dexie-backed) and add the menu entry and lazy routes `schedule` and `schedule/:sessionId`; update menu tests. Verify: `npx nx test attendee`.
- [x] 7.2 Build the schedule screen: days by event zone, day selector, track filter, empty and day-empty states, freshness and refresh like the content screens. Verify: component tests (two days, filter, event-local time, drafts absent, empty, offline stored and not stored, hostile text).
- [x] 7.3 Build the session screen: times, room, track, type, abstract and speakers (Markdown rendered from the tree), not-found for draft or unknown. Verify: component tests including unpublished speaker hidden and an unsafe abstract.
- [x] 7.4 Confirm the attendee initial bundle did not grow (screens are lazy) and no `innerHTML` or `bypassSecurityTrust*` was added. Verify: `npx nx build attendee` and `npm run check:bundles`.

## 8. End-to-end (Playwright)

- [x] 8.1 An editor creates lists, speakers and sessions with times in the event zone, links speakers in order, publishes, reorders a list and deletes a track in use; an attendee then sees the published schedule by day in event time, filters by track and opens a session; drafts are absent.
- [x] 8.2 Hostile text in titles, abstracts, biographies and names is literal in manage and in the attendee app, and nothing runs.
- [x] 8.3 Validation: end before start, blank title and duplicate names show their label keys and save nothing.
- [x] 8.4 A viewer sees every row read-only, and a write from an altered client is refused; an organiser of another organisation gets not-found; an AAL1 session cannot reach the editors.
- [x] 8.5 Offline: an attendee who opened the schedule reopens it offline and sees it; an unpublished session disappears after a refresh; sign-out clears the stored schedule (page clock for time).
- [x] 8.6 Update existing manage and attendee e2e tests for the new menu entries.

## 9. Docs and finish

- [x] 9.1 Update `CLAUDE.md` "Where things live" (schedule repository, stores, screens) and the `packages/db` and `packages/offline` notes for the new tables.
- [x] 9.2 Run lint, unit, pgTAP and Playwright tests, `nx run-many -t build lint test typecheck`, `check:service-role`, `check:bundles`; regenerate DB types (expect the new tables only); run `openspec validate add-schedule --strict`.
