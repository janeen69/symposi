## Context

See proposal.md for motivation. Current state, checked in the code:

- Four per-event content tables (`faq_groups`, `faq_entries`, `venues`, `info_pages`) share `contentColumns`, `contentConstraints` and `contentPolicies` (`packages/db/src/schema/content-policies.ts`): composite fk to the event, `sort_order`, `is_published`, `updated_by` set by the `guard_event_content` trigger, organisers read everything at AAL2, everyone else reads published rows of events they can see, editors and owners write.
- `ContentRepository` (supabase-js, RLS) maps database errors to label keys and validates with `validateContentFields`. `ContentEditorStore` (angular-core) is the manage-side pattern: read every row, one write at a time, re-read after success. The attendee side reads four cached tables together (`eventContent`, `refreshEventContent`) through the Dexie-backed `CachedReads`.
- Events have `timezone` (IANA), `start_date` and `end_date`. Nothing yet converts or formats time zones.
- The manage menu (`apps/manage/src/app/event/menu.ts`) and attendee menu are config arrays of `MenuEntry`.

## Goals / Non-Goals

**Goals:** a schedule that organisers build in manage and attendees read offline, following the existing content patterns so that RLS, validation, caching and rendering rules are the same.

**Non-Goals:** see the proposal. Also no change to existing tables' behaviour, and no new Realtime channels or Storage buckets.

## Decisions

### 1. Tables

All new tables carry `organisation_id` and `event_id` with the composite fk `(organisation_id, event_id) -> events (organisation_id, id)` on delete cascade, indexes on both, `updated_by`, `created_at` and, where edited, `updated_at` (set by the existing triggers).

| Table | Own columns | Constraints |
|---|---|---|
| `tracks`, `session_types` | `name`, `sort_order` | name 1-80 chars, not blank; unique `(event_id, lower(btrim(name)))`; `unique (event_id, id)` |
| `rooms` | `name`, `sort_order`, `venue_id` null | as above; fk `(event_id, venue_id) -> venues (event_id, id)` on delete set null |
| `speakers` | `name`, `job_title`, `company`, `bio_md`, `sort_order`, `is_published` | name 1-120, title and company at most 120 and not blank when set, bio at most 5000; unique lower-cased name per event; `unique (event_id, id)` |
| `sessions` | `title`, `abstract_md`, `start_at`, `end_at` (timestamptz), `room_id`, `track_id`, `session_type_id`, `is_published` | title 1-160, abstract at most 10000, `end_at > start_at`; `unique (event_id, id)`; index `(event_id, start_at)`; composite fks `(event_id, room_id) -> rooms (event_id, id)` (same for track and type) **on delete set null (column)** |
| `session_speakers` | `session_id`, `speaker_id`, `sort_order` | pk `(session_id, speaker_id)`; fks `(event_id, session_id) -> sessions` and `(event_id, speaker_id) -> speakers`, both on delete cascade |

`ON DELETE SET NULL (column)` with a column list needs PostgreSQL 15 or later; the pgTAP test "deleting a track keeps its sessions" proves it on the local stack. The `venues` table gains `unique (event_id, id)` in a new migration (additive, never an edit of a committed one) so rooms can reference it.

*Alternatives:* a `speaker_ids uuid[]` column on sessions (rejected: no foreign keys, and the database must enforce them); one polymorphic `lists` table (rejected: weaker types and constraints); sessions with `sort_order` (rejected: the order is the time).

### 2. RLS

- `tracks`, `rooms`, `session_types`: select `is_organiser(event_id) or exists (select 1 from events e where e.id = event_id)`, so lists follow the event's visibility exactly as content does (the subquery runs as the caller). Insert, update, delete: `is_organiser(event_id, 'organiser_editor')`.
- `speakers`, `sessions`: the existing `contentPolicies` (published and visible, or organiser; editor writes).
- `session_speakers`: select `is_organiser(event_id) or (exists (select 1 from sessions s where s.id = session_id) and exists (select 1 from speakers p where p.id = speaker_id))`; both subqueries run as the caller, so a link is readable only when its session and speaker are. Writes need an editor.
- `guard_event_content` (existing) is attached to every new table: it records `updated_by` and refuses to move a row to another event.
- Every table gets pgTAP isolation tests (other organisation, other event, each lower role, anonymous, AAL1), and the RLS coverage test keeps passing.

### 3. Data paths

All reads and writes use supabase-js through a new `ScheduleRepository` (RLS applies). No Drizzle at runtime, no Edge Function, no `service_role`. It mirrors `ContentRepository`: `Result` values, errors mapped to label keys (`content.error.*`), validation before the request. `listSchedule(eventId)` issues the six reads together and fails as a whole, so a cache never stores a partial schedule.

Replacing a session's speakers uses a public function `set_session_speakers(session_id, speaker_ids[])`, `SECURITY INVOKER`, `search_path` empty, executable by `authenticated` only (not `anon` or `public`). It deletes the session's links and inserts the new ones with their position in one transaction; RLS applies to both statements, so a caller who cannot write, or who names another event's speaker, changes nothing. *Alternative:* delete-then-insert from the client (rejected: a failure in between leaves the session with no speakers).

### 4. Time

Times are stored as UTC and handled in the event's zone by pure helpers in `packages/domain` (no dependency, `Intl` only): `zonedLocalToUtc('2027-06-01T09:00', tz)`, `utcToZonedLocal(iso, tz)`, `formatInZone(iso, tz, options)` and `dayKeyInZone(iso, tz)`. A local time that does not exist (spring-forward gap) is rejected with `content.error.bad_time`; an ambiguous one (autumn overlap) takes the first occurrence. A session that crosses midnight belongs to its start day. Forms use `<input type="datetime-local">` read as event-local time, with the zone named beside it.

### 5. Validation and labels

`packages/domain` gains `SCHEDULE_LIMITS` and `validateScheduleFields(kind, fields)` for the five kinds (reusing `validatePlainText`, `validateMarkdownSource`) and a check that the end is after the start. `ContentKind` and `ContentRepository` are unchanged. New label keys: attendee `schedule.*` (title, empty state, day empty, all tracks, time zone, session labels, not found), organiser `manage.sessions.*`, `manage.speakers.*`, `manage.lists.*`, `manage.nav.sessions|speakers|lists`, and the save error `content.error.bad_time`. Organiser keys stay out of the Wording screen (existing rule: a `manage` segment or an error namespace).

### 6. Offline (attendee)

Six cached tables, scope event, 10 minutes stale (a schedule changes more than static content), 30 s minimum interval, manual refresh offered: `tracks`, `rooms`, `sessionTypes`, `speakers`, `sessions`, `sessionSpeakers`. They are read and refreshed together by `schedule` / `refreshSchedule` on `CachedReads`, shaped like `eventContent`, with replace-only refresh so unpublished and deleted rows disappear. Pruning on event-list change, sign-out and user change cover all six (the existing `content.test.ts` pattern is extended). Network-only defaults in angular-core stay for manage, which never imports Dexie. No outbox: attendees write nothing here.

### 7. Attendee screens

New lazy children of `e/:slug`: `schedule` and `schedule/:sessionId`, and a menu entry (`schedule.title`, `calendar-outline`, registered with `addIcons`). A `ScheduleStore` (angular-core) follows the open event like `EventContentStore`. The schedule groups sessions by `dayKeyInZone`, picks the first day with sessions (or today's, when the event is running), and offers a native-button day selector and a track `select`. Session text is plain text; abstracts and biographies render through `sym-markdown`. Nothing uses `innerHTML` or `bypassSecurityTrust*`.

### 8. Manage screens

A `ScheduleEditorStore` (angular-core) like `ContentEditorStore`: reads all six tables, one write at a time with the in-flight guard, no request offline, re-read after success, resets on event change. Lazy children `sessions`, `sessions/new`, `sessions/:id`, `speakers`, `lists`. The sessions list is grouped by day in the event zone. The session form picks room, track and type from selects and speakers from an ordered list (add, remove, up, down) saved through `set_session_speakers` after the session row. Lists reorder with up and down buttons as content does. `EditingStore.canEdit` hides controls from viewers (display only).

### 9. Realtime, storage

None. Photos for speakers are a later change that adds a Storage bucket and policies.

## Risks / Trade-offs

- **Creating a session and its speakers is two requests** (row, then `set_session_speakers`) → the form shows the failure of the second, keeps the typed text and the session exists without speakers until saved again; re-saving is idempotent.
- **Last write wins** on concurrent edits and **reorder is not atomic** (as for content) → re-read after each write; accepted.
- **Daylight-saving edge cases** → pure helpers with unit tests for gaps, overlaps and midnight; a nonexistent local time is rejected rather than guessed.
- **Bundle size** → the schedule screens are lazy children; the attendee initial bundle is already over its 1 MB warning, so add no eager imports.
- **Public RPC surface** → one function, invoker rights, `authenticated` only, pgTAP-tested for denial by role, event and organisation.
- **Schedule size on a phone** (hundreds of sessions) → six small tables cached per event; fine for the expected scale, revisit with virtual scrolling if needed.

## Migration Plan

Additive migrations only (new tables, one added unique index on `venues`, one function). No data migration. Deploy the database, then both apps. Rollback: revert the apps; the tables are unused and can stay.
