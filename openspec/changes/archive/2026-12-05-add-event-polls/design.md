# Design

## Context

See proposal.md. The attendee cache is a registry of tables read cache-first and refreshed wholesale per event, with a `CachedReader.applyRows` that writes single rows (the outbox uses it to record acknowledged writes). Feedback showed the pattern for a person's own rows (primary key on user and target, trigger-set timestamps, security-invoker helpers). Lists are organiser-ordered with `sort_order` and edited in manage with up and down buttons. Organiser checks use `private.is_organiser(event_id[, role])`, membership checks `private.is_event_member(event_id)`. Votes are the first attendee write that is deliberately not queued.

## Goals / Non-Goals

**Goals:** one vote per person enforced by the database; a results rule the server enforces and the device only uses to avoid pointless requests; polls readable offline with no outbox; organisers see totals only.

**Non-Goals:** the items in the proposal's non-goals, a vote history table, Realtime, rate limiting (nothing guessable; a vote needs a signed-in member).

## Decisions

### 1. Tables

All carry `organisation_id`; event-owned ones carry `event_id`, both indexed. Every foreign key to `events` is `(organisation_id, event_id)`.

`polls(id, organisation_id, event_id, session_id null, question, status, start_at null, end_at null, published_at null, allow_vote_change, results_visibility, created_at, updated_at, updated_by)`
- `unique (event_id, id)` for composite foreign keys. `(event_id, session_id)` references `sessions (event_id, id)` with `ON DELETE SET NULL (session_id)`, which Drizzle cannot express, so it goes in the hand-written migration like the schedule links.
- Checks: `status in ('draft','published','ended','archived')`; `results_visibility in ('never','after_close','after_vote','always')` (default `never`, the safe default); `allow_vote_change` default false; `end_at > start_at` when both are set; question not blank, at most 300 characters. Lists and limits come from `packages/domain`.
- Indexes: `(event_id)`, `(organisation_id)`, `(event_id, session_id)`.

`poll_options(id, organisation_id, event_id, poll_id, label, sort_order, created_at, updated_at, updated_by)`
- `(event_id, poll_id)` references `polls (event_id, id)` cascade; `unique (poll_id, id)` for the vote key. Checks: label not blank, at most 200 characters, `sort_order >= 0`. A poll has at most 20 options (limit in domain, enforced by the editor and a trigger count). Index `(poll_id, sort_order)` and `(organisation_id)`.

`poll_votes(user_id, poll_id, option_id, organisation_id, event_id, created_at, updated_at)`
- Primary key `(user_id, poll_id)`; `user_id default auth.uid()` references `auth.users` cascade. `(event_id, poll_id)` references `polls (event_id, id)` cascade and `(poll_id, option_id)` references `poll_options (poll_id, id)` cascade, so an option of another poll cannot be named. Indexes `(poll_id, option_id)` for counting, `(organisation_id)`, `(event_id)`.

### 2. Triggers

- `guard_event_content` (existing) on `polls` and `poll_options`: records `updated_by`, refuses moving a row to another event.
- `guard_poll`: sets `published_at := now()` the first time the status becomes `published` and never changes it afterwards; allows any move between the four states (no transition table), so reopening is ended to published; refuses any status other than draft with fewer than two options; the question's wording stays editable for typo fixes, only the option set is frozen.
- `guard_poll_option`: refuses insert and delete once the poll has `published_at` set (whatever its state, so moving a poll back to draft cannot reopen the answers to editing under existing votes), and refuses changing `sort_order` or `poll_id` then; the wording may change. A cascade from deleting the poll is allowed because the parent row is already gone when the check runs, and a pgTAP test proves it.
- `guard_poll_vote`: sets `created_at` on insert and keeps it and the key columns on update, maintains `updated_at`, like the feedback trigger.

### 3. RLS, all `to authenticated`

- `polls` select: `private.is_organiser(event_id) or (private.is_event_member(event_id) and status in ('published','ended'))`; insert, update, delete: `private.is_organiser(event_id, 'organiser_editor')` (owners satisfy "at least editor").
- `poll_options` select: organiser, or member and `exists (select 1 from polls p where p.id = poll_id and p.status in ('published','ended'))` (runs as the caller, so drafts and archived polls are invisible); write: editor.
- `poll_votes` select: `user_id = auth.uid()` only, so organisers, speakers and everyone else read nothing. Insert, with check: own row, member, and an open poll (status `published` only, `coalesce(start_at, published_at) <= now()`, and `end_at is null or end_at > now()`). Update, using own, with check the same open test and `allow_vote_change`. No delete policy; rows go by cascade.

Expressions use the server's `now()`. The device clock only decides what to show.

### 4. Voting function

`cast_poll_vote(poll_id, option_id)` is `security invoker`, so the policies above still apply as a second line. It reads the poll as the caller (a draft, archived or other event's poll is "not found"), then raises distinct errors (`poll_not_found`, `poll_not_open`, `poll_closed`, `poll_bad_option`, `poll_already_voted`), then inserts with `on conflict do nothing`; on conflict it returns the existing row when the option is the same, updates when `allow_vote_change`, and otherwise raises `poll_already_voted`. It returns the vote row. The repository maps each error to a `polls.error.*` label key and a network failure to `polls.needs_connection`.

Rejected: plain upserts with policies only (the refusals would all look like `42501` and the screen could not say why); a security-definer function (it would bypass the policies for no gain).

### 5. Results function

`poll_results(poll_id)` is `security definer` with an empty `search_path`, granted to `authenticated` only. It takes identity from `auth.uid()`, reads the poll, and returns one row per option in order (`option_id`, `votes`, zero when none) if the caller is an organiser of the event at AAL2, or a member and the poll is published or ended and the rule allows: `always`; `after_vote` and the caller has a vote; `after_close` and the poll is ended or its end has passed; never `never`. Otherwise it raises `poll_results_hidden` (or `poll_not_found` for drafts, archived polls and non-members). It returns counts only. Counting on demand is fine at event scale; no counts table.

Small totals can identify a voter (one vote in a poll with a single voter); accepted, noted in the proposal's privacy section, and organisers see totals anyway.

### 6. Data paths

All supabase-js through `PollsRepository`, with `Result` values and label-key errors: `list(eventId)` (polls with options), `listOwnVotes(eventId)` (filters on the caller), `vote(pollId, optionId)`, `results(pollId)`; organiser writes `savePoll`, `setOptions`, `setStatus` (any state to any), `remove`, and `totals(pollId)` (the same function). No Edge Function, Drizzle runtime or `service_role`.

### 7. Offline

Three cached tables, `polls`, `pollOptions` (event scope, one minute stale, 30 second minimum interval, refresh button on the Polls screen) and `pollVotes` (the person's own rows, same timing, no button). They are read and refreshed together. A one minute stale time lets a poll that opens, closes, is ended, reopened or archived show its new state soon without a request each time a screen opens. Refresh replaces the scope wholesale, so a poll that is deleted, moved to draft or archived, or goes out of reach disappears from the device on the next refresh.

There is no outbox kind. After the server accepts a vote, the store writes the returned row with `applyRows('pollVotes', eventId, …)`, so reopening the poll needs no request. A refresh that started before the vote and lands after it could overwrite the new row, so the store re-applies its latest vote for that poll after a refresh settles (the same race feedback tests). Totals are never stored.

Connectivity is not read from `navigator.onLine`, which is unreliable. A call that fails at the network layer returns `polls.needs_connection`, and the screen disables voting and totals while the last attempt failed or the browser reports offline, trying again on the next tap or refresh. Reading from the cache continues either way. Sign-out, user change and event pruning clear the new tables through the existing lifecycle.

### 8. Gate on the device

Pure helpers in `packages/domain`: `pollOpensAt(poll)`, `pollIsClosed(now, poll)`, `pollState(now, poll, ownVote)` returning `not_open`, `open`, `open_voted`, `closed`, `closed_voted` for published and ended polls (a closed poll is ended or past its end time), and `pollResultsPolicy(now, poll, ownVote)` returning `show`, `hidden_always`, `hidden_until_closed` or `hidden_until_voted`. The screens switch on these, so every rule is unit-tested without a component. Time comes from the injected `Clock`. A skewed device clock can show a poll as open that the server refuses, or the reverse; the server's refusal wins, and `polls.error.not_open` and `polls.error.closed` explain it.

### 9. Screens

Attendee: Polls menu entry (lazy chunk) with a list (state badge, start time in the event's zone), a poll screen with radio answers in the organiser's order, a confirm button, the person's answer, the results state and, when allowed, bars with counts and shares. The session screen lists linked polls from `PollStore`. Native buttons and a radio group with accessible names by label key; text only, no `innerHTML`.

Manage: Polls menu entry, a list, and an editor with question, answers (up and down buttons, add, remove while a draft), session picker, start and end in the event's zone, the two settings, a state control (draft, published, ended, archived, any to any) that says what each move does to attendees, with a prompt for a new end time when a poll whose end has passed is reopened, a state filter (archived polls are listed there), delete (with a confirmation naming the votes), and totals once published. Moving a poll that has votes to draft or archived warns that the votes are kept and hidden. Viewers see it read-only (`EditingStore`, display only). Labels with a `manage` segment follow the existing rule.

### 10. Labels

New keys in `packages/domain`: `polls.title`, `polls.none`, `polls.not_open`, `polls.open`, `polls.closed`, `polls.voted`, `polls.vote`, `polls.change_vote`, `polls.your_answer`, `polls.needs_connection`, `polls.results.*` (the three hidden reasons, `title`, `votes`), `polls.error.not_open`, `polls.error.closed`, `polls.error.already_voted`, `polls.error.not_counted`, `polls.error.results_hidden`; manage keys under `polls.manage.*`.

## Risks / Trade-offs

- **Any-to-any states let an editor hide a poll people have voted on** → by decision; votes are kept, the editor warns, and publishing again restores it.
- **Reopening an ended poll whose end time has passed would stay closed** → the manage editor asks for a new end time in the same step; the server does not force it, since a past end time is a legal state.

- **A cached poll can be out of date** → one minute stale time, refresh on foreground, the server decides on every vote and totals request.
- **Votes need a connection** → by decision; the UI says so, and nothing is queued, so no vote can arrive late or be silently dropped.
- **Totals identify a voter in tiny polls** → accepted; organisers see totals anyway.
- **Frozen answers cannot be fixed by restructuring** → wording stays editable; otherwise delete and recreate the poll. Freezing keys on the first publish, not the current state.
- **A refresh racing a vote** → re-apply after refresh, tested.
- **Votes are personal data** → deleted with the person, poll or event; data export and retention must include them.

## Migration Plan

Generated migrations for the three tables, checks, indexes and policies; a hand-written migration for the session link (`SET NULL (session_id)`), the triggers, `cast_poll_vote` and `poll_results`, with grants. Review the SQL; rollback drops them. The Dexie change is three registry entries.
