## Why

Attendees can now read an event's information pages, FAQ and venues, but only seed data can fill them: organisers have no screen to write content or reword labels. The repositories, RLS and validation already exist, so this change adds the organiser screens that make the attendee app useful for a real event.

## What Changes

- Manage app: a side menu inside an open event with **Overview, Information pages, FAQ, Venues and Wording**, drawn from configuration (label key, route, icon), like the attendee menu. Sign out and "Your events" stay at the bottom.
- **Information pages**: list, create, edit (title, slug, Markdown body with a live preview), publish or unpublish, reorder, delete.
- **FAQ**: groups and their entries on one screen: create, edit, move an entry to another group, publish, reorder, delete (deleting a group deletes its entries, after a confirmation).
- **Venues**: create, edit (name, plain-text address, Markdown notes), publish, reorder, delete.
- **Wording**: every attendee-facing label with its default, an editor for the per-event override, a reset to default, and a filter for changed labels.
- Viewers (and anyone without an editor role) see the same lists read-only, with no edit controls.
- Validation uses the existing `packages/domain` validators before any request; save errors are shown by label key.
- New label keys with English defaults for the organiser screens.

## Capabilities

### New Capabilities
- `manage/content-editing`: organiser editing of information pages, FAQ and venues, and the in-event menu that reaches them.
- `manage/label-editing`: organiser editing of per-event label overrides.

### Modified Capabilities
None. Existing requirements are unchanged; the database rules already specified who may write.

## Non-goals

- Event branding (name, dates, colours), logo and banner images (no Storage bucket yet), and membership or attendee management: later changes.
- Drag-and-drop reordering (up and down controls are used; drag can come later).
- Draft previews as an attendee, scheduled publishing, revision history, concurrent-edit merging (last write wins).
- Any offline behaviour: manage is online-only.
- Any schema or policy change.

## Impact

- **Apps:** `apps/manage` (routes, pages). `apps/attendee` untouched.
- **Packages:** `packages/ui` (manage shell takes menu entries; small editor pieces), `packages/angular-core` (content and label editing stores built on the repositories), `packages/domain` (label keys for organiser screens, and a way to list the attendee-facing label keys).
- **Database:** none. Existing pgTAP tests already cover the write rules for all four content tables and `event_labels`.
- **Bundle:** manage is at about 988 kB against its 1 MB error limit; the screens are lazy routes, but the shell menu change is in the initial chunk (see design).

## Security and privacy

Writes go through supabase-js, so RLS decides: only `organiser_editor` and `organiser_owner` with an AAL2 session may write; viewers read only; another event's or organisation's organiser gets nothing. Hiding controls is a convenience, and an e2e test proves a viewer's write is refused by the database. Organiser text is stored as typed and rendered only through the `packages/content` tree. `updated_by` is never sent.

## Assumptions and open decisions

- No open decision is touched.
- Assumed: branding and memberships are separate changes, so this one stays about content and wording.
- Assumed: the labels editor lists only attendee-facing keys; keys for the organiser screens themselves are not per-event wording.
- Private platform repo: nothing needed.
