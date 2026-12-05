# Tasks

## 1. Database

- [x] 1.1 Add `polls`, `poll_options` and `poll_votes` in `packages/db` with checks, indexes, composite foreign keys (except the session link) and the RLS policies from design.md, using the status, visibility and limit constants from `packages/domain`; generate the migration and review the SQL. Verify: `npm run db:generate` then `npm run db:reset` apply it and `npm run db:generate` reports no further changes.
- [x] 1.2 Hand-written migration: the `(event_id, session_id)` link with `ON DELETE SET NULL (session_id)`, the triggers `guard_poll`, `guard_poll_option` and `guard_poll_vote` (plus `guard_event_content` on polls and options), `cast_poll_vote` (security invoker) and `poll_results` (security definer, empty search path), with grants to `authenticated` only. Verify: `npm run db:reset` applies it and `npm run db:generate` reports no changes.

## 2. Tests (pgTAP)

- [x] 2.1 pgTAP for `polls` and `poll_options`: attendee and speaker read published and ended only, drafts and archived hidden; organiser owner, editor, viewer at AAL2 read all, without AAL2 none; editor writes, viewer, attendee and other organisation refused; other event and anonymous read none; session link of another event refused, session delete unlinks; any-to-any state moves including reopen, draft to archived and archived to published; first publish time recorded once and kept on republish; fewer than two options cannot leave draft; options frozen after the first publish even when back in draft, wording editable; deleting a poll cascades through the frozen-options trigger; end after start; limits. Verify: `npm run db:test` passes, including the RLS coverage test.
- [x] 2.2 pgTAP for `poll_votes`, `cast_poll_vote` and `poll_results`: one vote per person and poll; draft, archived, before start, after end, ended and non-member refused with the distinct errors; answer of another poll refused; change allowed or refused by the setting; same answer twice is a no-op; timestamps set by the server and `created_at` kept; only the author reads votes, organisers and speakers none; cascades on poll, event and account; each results rule (never, after close, after vote, always) for attendees, organiser at AAL2 always, without AAL2 refused, drafts, archived polls and outsiders refused, zero counts for unvoted answers. Verify: `npm run db:test` passes.

## 3. Domain and data-access

- [x] 3.1 Add the constants (statuses, visibility values, limits), types, the state helpers `pollOpensAt`, `pollIsClosed`, `pollState` and `pollResultsPolicy`, and the label keys with English defaults (design.md section 10). Verify: `npx nx test domain` covers every state, the boundaries (start, end, no start time, ended, archived), time-zone independence and the label drift guard.
- [x] 3.2 Add `PollsRepository` (reads, `vote`, `results`, organiser writes and `totals`, label-key errors, network failures as `polls.needs_connection`, no request for invalid input) and export it. Verify: unit tests in `packages/data-access`, and a real-stack test in `tests/integration` for an attendee, another attendee, an organiser, a draft, a poll not yet open and a closed poll.

## 4. Offline and Angular wiring

- [x] 4.1 Register `polls`, `pollOptions` and `pollVotes` in the offline registry (one minute stale) and make sign-out, user change and event pruning clear them. Verify: registry and lifecycle tests, including that nothing from a previous user is readable.
- [x] 4.2 Add `polls` to `CachedReads` and build `PollStore` (list with state, own votes, `vote` with write-through to the cache, results request gated by `pollResultsPolicy`, connectivity state, reset on event change). Verify: store tests for vote then reopen without a request, refresh racing a vote, offline reading, refusals, the hidden reasons and an event switch; plus an editor store for manage with the same tests style as the schedule editor.

## 5. Attendee UI

- [x] 5.1 Add the Polls menu entry, list, poll screen (voting, change rule, results states, needs-connection state) and the linked-polls section on the session screen, as a lazy chunk. Verify: component tests for each state, double tap, refused vote, hidden and shown results, offline, text-only rendering of markup, accessible names, and that no `innerHTML` or `bypassSecurityTrust*` is used.
- [x] 5.2 Confirm the attendee initial bundle did not grow beyond the store and helpers. Verify: `npx nx build attendee` and `npm run check:bundles`.

## 6. Manage UI

- [x] 6.1 Add the Polls menu entry, list and editor (question, ordered answers, session picker, times in the event zone, settings, the state control with its warnings and the new-end-time prompt on reopen, a state filter, delete with confirmation, totals). Verify: component tests for editor, viewer, validation, locked answers after the first publish, reopen with and without a past end time, archive and the votes-kept warning, markup shown as text and a failed save.

## 7. End to end and integration

- [x] 7.1 Playwright (page clock): a poll before its start is not openable and opens when the clock passes it; end then reopen, archive and republish a poll and see the attendee view follow after a refresh; vote once and see it on the server; change the vote only where allowed; each of the four results rules; reopen a voted poll with hidden results and see no request for it; offline the poll and the own vote are shown and voting and totals say a connection is needed; another attendee cannot see the vote; an organiser sees totals and no names; sign-out clears the cache. Verify: `npm run test:e2e`.
- [x] 7.2 Update existing e2e and component tests affected by the menu and the session screen. Verify: `npm run test:e2e` and `npx nx run-many -t test`.

## 8. Wrap-up

- [x] 8.1 Update `CLAUDE.md` "Where things live" (repository, store, cached tables, helpers) and `packages/offline/CLAUDE.md`, `packages/db/CLAUDE.md` (triggers, functions), and the decisions in `openspec/config.yaml` (online-only votes, own-vote write-through cache, totals only, results rule on the server); add the data-export and retention note for `poll_votes`. Verify: docs match the code.
- [ ] 8.2 Run lint, unit, pgTAP, integration and Playwright tests, `npx nx run-many -t build lint test typecheck`, `npm run check:service-role`, `npm run check:bundles`; regenerate DB types (expect only the new tables and functions); run `openspec validate add-event-polls --strict`. Verify: all pass.
