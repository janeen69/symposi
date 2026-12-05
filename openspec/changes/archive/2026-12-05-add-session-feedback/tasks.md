# Tasks

## 1. Database

- [x] 1.1 Add `events.feedback_window_hours` (default 24, check 0 to 720) and `sessions.feedback_code` (generated default, format check) in `packages/db`; add the code generator and `regenerate_feedback_code(session_id)` as hand-written SQL (`security invoker`). Verify: `npm run db:reset` applies it and every existing seed session has a distinct valid code.
- [x] 1.2 Add `session_feedback` with composite foreign keys, indexes, checks, the timestamp trigger (server-set `created_at`, immutable keys, `updated_at`) and the RLS policies from design.md, and the `session_feedback_summary` view with `security_invoker`; generate the migration and review the SQL. Verify: `npm run db:generate` reports no further changes and `npm run db:reset` applies it.
- [x] 1.3 Confirm which profile fields an organiser may read for an attendee of their event, and report if display names are not readable (stop and ask rather than loosen `profiles`). Verify: a pgTAP test that states the answer.

## 2. Tests (pgTAP)

- [x] 2.1 Write pgTAP tests for `session_feedback`: author reads and writes own rows; another attendee reads none; organiser owner, editor and viewer at AAL2 read all of their event, without AAL2 none; organiser of another event or organisation none; speaker-only member sees own only; anonymous; non-member refused; draft session refused; before start refused; after the window accepted; session of another event refused; cannot act for or move to another user; rating and comment checks; idempotent upsert; client-supplied `created_at` ignored and kept on edit; no delete policy; cascades on session, event and account deletion; unpublish then publish keeps the row. Verify: `npm run db:test` passes, including the RLS coverage test.
- [x] 2.2 Write pgTAP tests for the summary view (organiser, attendee, other event) and for `sessions.feedback_code` and `events.feedback_window_hours` (default, range check, editor may change, viewer, attendee and other organisation may not, code visible to attendees only for published sessions, `regenerate_feedback_code` allowed for editors only and changes only the code). Verify: `npm run db:test` passes.

## 3. Domain and data-access

- [x] 3.1 Add the label keys with English defaults (see design.md section 9), the comment and rating limits, and `normaliseFeedbackCode`, `feedbackWindow` and `feedbackState` helpers with the `Event` and `Session` types carrying the new fields. Verify: `npx nx test domain` covers each state, the boundaries (start, end plus window, window of 0), time-zone independence, and the label drift guard.
- [x] 3.2 Add `FeedbackRepository` (`listOwn`, idempotent `submit`, `summary`, `listForSession`, `regenerateCode`, label-key errors, no request for bad input) and export it. Verify: unit tests in `packages/data-access`, plus a real-stack test in `tests/integration` for another attendee, an organiser-attendee (own rows only), an organiser, a draft session and a session not yet started.

## 4. Offline and Angular wiring

- [x] 4.1 Register `session_feedback` in the offline table registry (10 minutes stale, read with the schedule) and the `feedback.submit` outbox handler built from `FeedbackRepository`; make sign-out, user change and event pruning clear it. Verify: unit tests for the registry, a fake-clock outbox test for order, merge to the last edit, retry and permanent refusal, and a test that sign-out drops unsent feedback.
- [x] 4.2 Add `feedback` to `CachedReads` and a `FeedbackWrites` port (network-only default; the attendee app supplies the outbox version), and build `FeedbackStore` (effective own feedback, synchronous submit, pending state, reset on event change). Verify: store tests for offline submit, repeated edits, refresh landing first, refusal, event switch and an organiser-attendee.

## 5. Attendee UI

- [x] 5.1 Add the feedback entry, code step and form to the session screen, switching on `feedbackState`, with the pending text, the name notice and the closed state. Verify: component tests for each state, wrong code, offline, edit pre-filled without the code, read-only after the window, no code cached, accessible names, and that no `innerHTML` or `bypassSecurityTrust*` is used.
- [x] 5.2 Confirm the attendee initial bundle did not grow beyond the store and helpers. Verify: `npx nx build attendee` and `npm run check:bundles`.

## 6. Manage UI

- [x] 6.1 Show the feedback code and the renew button (editors only) on the session editor. Verify: component tests for editor, viewer and a failed renew.
- [x] 6.2 Add the Feedback menu entry and screen: window setting (editors save, viewers read-only, validation), session summary, session detail with author, rating, comment as text and both timestamps in the event zone, and the empty and unnamed states. Verify: component tests, including markup in a comment shown as text and a viewer.

## 7. End to end and integration

- [x] 7.1 Playwright (page clock): enter a wrong code then the right one and submit online and see it on the server; submit offline, reconnect and see `submitted_at` and `created_at` differ; the form is absent before the start and closed after the window; edit own feedback; another attendee cannot see it; an organiser sees the author; sign-out drops unsent feedback. Verify: `npm run test:e2e`.
- [x] 7.2 Update existing e2e and component tests affected by the session screen and the session editor changes. Verify: `npm run test:e2e` and `npx nx run-many -t test`.

## 8. Wrap-up

- [x] 8.1 Update `CLAUDE.md` "Where things live" (repository, store, outbox kind, helpers) and the decisions in `openspec/config.yaml` (feedback table, code readable by design, window column, timestamps), and add the data-export and retention note for `session_feedback`. Verify: docs match the code.
- [x] 8.2 Run lint, unit, pgTAP, integration and Playwright tests, `npx nx run-many -t build lint test typecheck`, `npm run check:service-role`, `npm run check:bundles`; regenerate DB types (expect the new table, view, function and columns only); run `openspec validate add-session-feedback --strict`. Verify: all pass.
