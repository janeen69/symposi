# Proposal

## Why

Attendees can read the schedule but cannot keep a personal agenda. Bookmarking a session is the first thing an attendee writes, and it must work on a conference-floor connection: the tap has to succeed offline and reach the server later. The ordered offline outbox that the project design calls for does not exist yet; bookmarks are the first feature that needs it.

## What Changes

- New `bookmarks` table: one row per person and session, private to that person, event-scoped, composite foreign keys, RLS.
- New `BookmarksRepository` in `packages/data-access` (list, add, remove; idempotent writes).
- New offline outbox in `packages/offline`: an ordered, per-person queue of writes that survives reloads, replays on reconnect and foreground, and is cleared on sign-out, user change and loss of access to the event.
- Attendee app: a bookmark toggle on each session in the schedule and on the session screen, and a "My schedule" filter on the schedule screen. Both work offline.
- New label keys with English defaults for the new attendee text.

## Capabilities

### New Capabilities
- `schedule/bookmarks`: a person's private bookmarks of published sessions, and who may read and write them.
- `offline/outbox`: the ordered, durable queue of offline writes and how it replays.

### Modified Capabilities
- `app-shell/attendee-schedule`: ADDED requirements for the bookmark toggle and the "My schedule" filter.

## Impact

- Apps: attendee (screens, outbox wiring). Manage is unaffected; organisers cannot read attendees' bookmarks.
- Packages: `db` (table, policies, migration), `domain` (labels), `data-access`, `offline` (outbox, Dexie version 2), `angular-core` (bookmark store, outbox port), `ui` only if a shared toggle is useful.
- Tests: pgTAP isolation tests for the new table, unit tests for the outbox and stores, integration test against the real stack, Playwright offline flow.

## Non-goals

- Bookmark counts for speakers or organisers (a later change with its own privacy rules).
- Reminders, notifications or calendar export of bookmarked sessions.
- Offline writes other than bookmarks. The outbox is generic, but polls, feedback and the rest come in their own changes.
- Conflict screens: bookmark writes are idempotent, so the last action wins.
- Sharing an agenda with other people.

## Security and privacy

A bookmark is personal data about what a person intends to attend. Only its owner can read, add or remove it; organisers, editors, owners and other attendees cannot see it. A bookmark can only point at a session of the same event that the person can see (published). Deleting an account deletes its bookmarks. Sign-out and revoked access clear the device copy and any unsent writes. The data export feature, when built, must include bookmarks.

## Open decisions and assumptions

- Depends on none of the open decisions (booth staff eligibility, feedback form).
- Assumption: any signed-in person who can see the event may bookmark, whatever their event role, including organisers viewing the attendee app.
- Assumption: pending writes are dropped on sign-out (shared devices); the person is not asked to wait for them.

## Platform repo

Nothing required now. The private platform repo, if it ever reads attendee data for support or export, must treat `bookmarks` as private personal data.
