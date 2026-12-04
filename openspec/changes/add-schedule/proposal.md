# Proposal

## Why

Content screens exist in both apps, but an event companion is mostly its schedule: what is on, when, where, and who is speaking. Nothing in the database, the organiser app or the attendee app models sessions yet, so every later feature (bookmarks, feedback, polls) has nothing to attach to.

## What Changes

- New per-event tables: `tracks`, `rooms`, `session_types` (organiser-managed lists), `speakers` (organiser-entered records), `sessions`, and `session_speakers` (ordered link). RLS, composite foreign keys, constraints and pgTAP tests for all of them.
- `ScheduleRepository` in `packages/data-access`: reads, writes, publish, reorder (lists) and an atomic replace of a session's speakers.
- Manage app: Sessions, Speakers and Schedule lists screens (tracks, rooms, session types) in the event menu; times are entered and shown in the event's time zone.
- Attendee app: a Schedule screen (by day, filter by track) and a session screen with room, track, type and speakers, read through the offline cache.
- Label keys with English defaults for all new text (`schedule.*` for attendees, `manage.*` for organisers).
- Domain helpers for event-local time (convert and format with the event's IANA zone).

## Capabilities

### New Capabilities
- `schedule/sessions`: sessions with a time range, optional room, track and type, publishing and visibility.
- `schedule/schedule-lists`: tracks, rooms and session types as organiser-managed, orderable lists.
- `schedule/speakers`: speaker records and their ordered link to sessions.
- `manage/schedule-editing`: organiser screens for the above, with viewers read-only.
- `app-shell/attendee-schedule`: attendee schedule and session screens, offline.

### Modified Capabilities
None. Existing specs do not change.

## Impact

- **Database:** one migration set (tables, policies, triggers, one function). `packages/db`, `supabase/tests`, generated types.
- **Packages:** `domain` (limits, validation, time helpers, labels), `data-access`, `offline` (new cached tables), `angular-core` (schedule reads, editor store), `ui` (none expected).
- **Apps:** `attendee` and `manage` (new lazy routes and menu entries).
- **Private platform repo:** nothing.

## Security and privacy

Same model as event content: organiser editors and owners at AAL2 write; organisers read everything; everyone else reads only published sessions and speakers of events they can already see. Speaker records hold only what organisers type (no account link, no personal email). Another event's or organisation's rows are never readable or referenceable (composite foreign keys).

## Open decisions and assumptions

- Speakers are organiser-entered records, not event memberships (chosen with the user). Linking a speaker to an account arrives with import or profiles later.
- Tracks, rooms and types have no publish flag: they are names, visible with the event. A published session shows only what is attached.
- Deleting a track, room, type or speaker never fails: sessions keep working and lose that link.

## Non-goals

Bookmarks and a personal agenda, feedback, polls, session tags and levels, clash detection and room capacity, speaker photos (Storage), Salesforce import (`source`/`external_id`), calendar export, drag-and-drop ordering, a speakers list screen for attendees, search.
