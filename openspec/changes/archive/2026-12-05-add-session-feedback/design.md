# Design

## Context

See proposal.md. The schedule is cached per event (10 minutes stale, read and refreshed together), and bookmarks added the outbox: a generic ordered queue with per-kind handlers, key merging, and `applyRows` to update the cache on acknowledgement. Manage is online-only. Sessions are readable by attendees only when published. Organiser checks use `private.is_organiser(event_id[, role])`; membership checks use `private.is_event_member(event_id)`. Only organiser editors may update `events`.

## Goals / Non-Goals

**Goals:** feedback that works offline and online with the same screen; a gate that is cheap and works without a network; organisers can read who said what; a second user of the outbox that needs no engine change.

**Non-Goals:** server proof of attendance, rate limiting, server enforcement of the closing time, configurable questions, speaker view, deletion, moderation, polls.

## Decisions

### 1. The code lives on `sessions`, readable by attendees

`sessions.feedback_code text not null default private.new_feedback_code()`, with a check on length and alphabet. The generator picks five characters from an alphabet without look-alikes (no `0 O 1 I L`), via `gen_random_bytes`. A volatile default is evaluated per row when the column is added, so existing sessions each get their own code in the migration. Because it is a column of `sessions`, the existing select policy applies: attendees read it only for published sessions of events they belong to, organisers read it for all.

This is a deliberate trade-off (see proposal): anyone who can read the session can read the code, so the gate only stops casual or accidental feedback from people not in the room. The benefit is that the check works offline and the code is already in the cache.

Renewal is the function `regenerate_feedback_code(session_id)`, `security invoker`, which updates the row to a newly generated value, so RLS (organiser editor) decides and the caller cannot choose the value through the app. Editors can still write any value with a direct update, as they can edit every other column of a session; this is harmless and not prevented. The sessions editor (manage) shows the code and a renew button.

Rejected: a separate `session_codes` table readable only by organisers (needs an online check, which breaks the offline requirement); a hashed code in the cache (a five-character code is brute-forced instantly and the hash adds nothing).

### 2. Event setting

`events.feedback_window_hours integer not null default 24`, check between 0 and 720. Editors already may update `events`, so no policy change; the repository for events and the cached event row carry the field, so the attendee device has it offline. A test proves viewers and attendees cannot change it.

### 3. Table `session_feedback`

`session_feedback(organisation_id, event_id, user_id, session_id, rating smallint, comment text null, submitted_at timestamptz, created_at, updated_at)`.

- Primary key `(user_id, session_id)`, the natural key, so submit is an upsert and replay is harmless (the outbox rule). `user_id default auth.uid()`, references `auth.users` on delete cascade.
- Foreign keys: `(organisation_id, event_id)` to `events (organisation_id, id)` cascade; `(event_id, session_id)` to `sessions (event_id, id)` cascade.
- Indexes: `(event_id, session_id)`, `organisation_id`.
- Checks: rating 1 to 5; comment, when present, not blank and at most 2000 characters (limit in `packages/domain`).
- `created_at default now()`, `updated_at default now()`. A before-insert/update trigger sets `created_at := now()` on insert regardless of the input, keeps `created_at` and the key columns unchanged on update, and sets `updated_at := now()`. The client therefore cannot choose `created_at`.

RLS (all `to authenticated`):
- select: `user_id = auth.uid()` **or** `private.is_organiser(event_id)`. The organiser branch is the one the AAL2 rule already sits behind in that helper.
- insert, with check: `user_id = auth.uid()`, `private.is_event_member(event_id)`, and `exists (select 1 from public.sessions s where s.id = session_id and s.event_id = event_id and s.is_published and now() >= s.start_at)`. The subquery runs as the caller, so a draft session of someone else's event is invisible.
- update, using and with check: the same own-row test and the same session test, so an edit cannot be used to reach a session the person could not have submitted to.
- No delete policy: rows go only by cascade.

Rejected: enforcing `now() <= end_at + window` in the policy. An outbox write sent after reconnecting is always later than the submission, and the device clock is the only evidence of when it was made, so a server bound would reject honest feedback. The start bound is safe because a replay is never earlier than the submission.

Organisers who are also attendees: they may submit like anyone (membership rule) and the organiser read policy would return everyone's rows, so the attendee repository always filters on the caller's `user_id`, and a test proves that an organiser-attendee's cache holds only their own rows.

### 4. Summary view

`session_feedback_summary` is a view with `security_invoker = true` over `session_feedback`, grouped by `(event_id, session_id)` giving `count` and `avg(rating)`. Because it runs as the caller, an attendee sees only their own row counted and organisers see the event. Using a view avoids pulling every row into manage (PostgREST returns at most 1000 rows per request). The entries of one session are read on demand with `eq(session_id)`.

### 5. Data paths

All supabase-js through `FeedbackRepository`: `listOwn(eventId)` (filters on the caller), `submit(scope, input)` (upsert on `user_id,session_id`), `summary(eventId)` and `listForSession(eventId, sessionId)` (organiser use; RLS decides) and `regenerateCode(sessionId)` through the function. Results are `Result` values with label-key errors. Authors' names come from `profiles` via the existing `shares_visible_event` rule; `session_feedback.user_id` references `auth.users`, not `profiles`, so PostgREST cannot embed the name: the repository reads the entries, then reads `profiles` for the distinct `user_id`s (`in`), and joins them in code. A missing name becomes `feedback.manage.unnamed`. No Edge Function, Drizzle runtime or `service_role`.

The organiser name read depends on an existing policy, so a pgTAP test proves what an organiser can read, and a task verifies it before the screen is built. If organisers cannot read attendees' display names, we stop and ask rather than loosen the profile policy.

### 6. Offline: cached own rows and one outbox kind

`session_feedback` (own rows of the open event only) becomes the eighth cached table, 10 minutes stale, read and refreshed with the schedule, registered in the offline registry. The outbox gets the kind `feedback.submit`, key `feedback:<sessionId>`, payload `{ organisationId, eventId, sessionId, rating, comment, submittedAt }`. Repeated edits merge to the last one (the key rule), so `submittedAt` is that of the last edit. The handler calls `FeedbackRepository.submit`. A refusal by the database (draft session, before start, no membership) is permanent: the write is dropped and reported, the cache is corrected, and the screen shows `feedback.error.not_sent`. After acknowledgement `applyRows` writes the row, including the server's timestamps, into the cache.

`FeedbackStore` in `angular-core` follows the open event like `BookmarkStore`: effective own feedback is the cached rows with queued writes applied on top; `submit` enqueues and updates a signal synchronously; `pending(sessionId)` is true while queued. A `FeedbackWrites` port mirrors `BookmarkWrites`; the network-only default makes it a direct write.

### 7. Gate and window on the device

Pure helpers in `packages/domain`: `normaliseFeedbackCode(text)` (trim, upper-case, remove spaces and hyphens), `feedbackWindow(session, event)` returning `{ opensAt, closesAt }` from `start_at`, `end_at` and `feedback_window_hours`, and `feedbackState(now, session, event, ownRow)` returning one of `not_open`, `needs_code`, `open_with_row`, `closed`, `closed_with_row`, `no_code_cached`. The session screen switches on that state, so all rules are unit-tested without a component. Time comes from the injected `Clock` (device clock), as the reader does.

The unlock is not stored: an existing own row opens the form without the code; otherwise the code is asked each time the form is opened until the person has submitted once. Nothing about the code is persisted by the app.

### 8. Screens

Attendee: a `feedback.open` button on the session screen (shown by state), a code step (`feedback.code_prompt`, an input, `feedback.code_wrong`), then a form with five rating buttons (native buttons in a radio group, accessible names by label key), a comment textarea with a character count, the name notice, a submit button and `feedback.pending` when queued. No `innerHTML`. Lazy chunk.

Manage: a Feedback menu entry and screen with the window setting, the session summary table (ion-list on mobile, a table from 1024px), a session detail with entries (author, rating, comment as text, two timestamps in the event zone), and the code with a renew button added to the session editor. Labels with a `manage` segment are organiser text and are not reworded per event, so the new `feedback.manage.*` keys follow that rule.

### 9. Labels

New keys in `packages/domain`: `feedback.open`, `feedback.closed`, `feedback.code_prompt`, `feedback.code_wrong`, `feedback.code_unavailable`, `feedback.rating`, `feedback.comment`, `feedback.submit`, `feedback.pending`, `feedback.error.not_sent`, `feedback.notice.organisers_see_name`, `feedback.mine`; manage: `feedback.manage.none`, `feedback.manage.unnamed`, and screen text.

## Risks / Trade-offs

- **Anyone who can read the session can read the code** → accepted; the proposal and the context say so. Revisit if feedback is ever used for something that needs proof of attendance (a server check would then be needed, and offline submission would change).
- **Back-dating `submitted_at`** → recorded as untrusted; `created_at` is the trustworthy time, and the gap between them is what organisers or staff can use later.
- **A stale cache has no code** → the screen shows `feedback.code_unavailable` until the next refresh; the schedule refresh is 10 minutes stale so the first open after update refreshes it.
- **A renewed code only reaches devices that refresh** → offline devices still accept the old code; fine for a convenience gate.
- **Attributed feedback is personal data** → deleted with the account; the form says organisers see the name; the data-export and retention work in the wider roadmap must include this table.
- **Organiser read of names** → depends on the profile policy; verified first (see 5).
- **Dexie cache of sessions written before this change lacks the column** → handled by the `no_code_cached` state; no Dexie schema change is needed because rows are stored whole.

## Migration Plan

One Drizzle migration: add `events.feedback_window_hours`, add `sessions.feedback_code` (existing rows each get a code), the code generator and `regenerate_feedback_code` function (hand-written SQL via a custom migration), `session_feedback` with trigger and policies, and the summary view. Review the SQL. Rollback is dropping the view, table, function and columns; the Dexie change is a registry entry only.
