# Proposal

## Why

Organisers have no way to learn how sessions landed. The glossary already names a session code that "unlocks feedback", and the schedule and offline outbox now exist, so attendees can give a rating and comment on a session they attended, at a venue where the network is often poor, and organisers can read it.

## What Changes

This change delivers one capability: **attendees leave a rating and an optional comment on a session, gated by that session's code, and organisers read it.**

- Each session gets a generated feedback code (new column on `sessions`), shown to organisers in manage to hand to the speaker.
- A new `session_feedback` table: one row per person and session, with a rating (1 to 5), an optional comment, and the timestamps `submitted_at` (device clock), `created_at` and `updated_at` (server).
- Events get `feedback_window_hours` (default 24): feedback opens at the session start and closes that many hours after its end.
- Attendee app: a "Leave feedback" entry on the session screen. The form is reachable only after the correct code is entered and only inside the window; both checks are made on the device from cached data, so they work offline. Submissions go through the outbox. A person can reopen and change their own feedback while the window is open.
- Manage app: a Feedback screen with a per-session summary (count, average) and the entries of a session including who wrote each one; a window setting; the code is shown on each session, with a regenerate button for editors.
- Label keys with English defaults for all new attendee-facing text.

## Capabilities

### New Capabilities
- `schedule/session-feedback`: the feedback table, who may read and write it, the server rules and the timestamps.
- `manage/feedback-review`: what organisers see (summary, entries with author), the window setting and session code handling.

### Modified Capabilities
- `schedule/sessions`: ADDED requirement that a session carries a feedback code.
- `tenancy/organisations-and-events`: ADDED requirement that an event sets how long feedback stays open.
- `app-shell/attendee-schedule`: ADDED requirement for the feedback entry, code gate, window and offline behaviour on the session screen.

## Non-goals

- Speaker view of feedback (speakers are per-event records, not accounts). Roadmap: link speakers to accounts.
- Polls (a separate change), configurable feedback questions, exports, charts, filtering, moderation or deleting feedback.
- Server-side proof of attendance or of the closing time (see Open decisions).
- Notifications that feedback is open.

## Open decisions and assumptions

- Feedback form: fixed (rating and comment). Decided in exploration; the open decision is closed.
- The code is deliberately readable by anyone who can read the session, because the gate is a client-side convenience and works offline. The context's rule to rate-limit session feedback codes therefore does not apply here; nothing is guessable server-side. The server enforces only identity, event membership, a published session and "not before the session start". The closing time is not enforced by the server, because an offline write can legitimately arrive late.
- Organisers see who wrote each entry (decided in exploration), so attendees are told so on the form.

## Security and privacy

- Feedback is personal data attributed to its author. An author reads and changes only their own rows. Organisers of the event (owner, editor, viewer, at AAL2) read every row of their event. No one else reads any row: other attendees, speakers, other events and organisations, anonymous callers.
- Rows are deleted with the person's account, the session or the event.
- The form states that organisers can see the author's name (label key).
- `created_at` is set by the server and cannot be written by the client, so it can be trusted when filtering; `submitted_at` is untrusted and recorded only for investigation.
- No `service_role`, no Edge Function, no Realtime, no Storage.

## Impact

- Packages: `db` (table, view, column, function, migration), `domain` (types, label keys, limits), `data-access` (`FeedbackRepository`), `offline` (registry entry for the cached own rows, outbox handler kind), `angular-core` (`FeedbackStore`, window and code helpers), `ui` if shared components are used.
- Apps: `attendee` (session screen, feedback screen), `manage` (Feedback screen, session code display, menu entry).
- Tests: pgTAP for the new table and view, unit, integration, e2e.
- Private platform repo: none required. Platform staff can read feedback through the private schema or database access; there is no platform UI in this change.
