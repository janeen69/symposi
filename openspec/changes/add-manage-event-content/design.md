## Context

See proposal.md for motivation. Current state, checked in the code:

- `ContentRepository` already has create, update, delete, `setPublished`, `reorder` and the four reads for FAQ groups, FAQ entries, venues and pages, mapping database errors to label keys and validating with `validateContentFields`. `LabelsRepository` has `listOverrides`, `saveOverride` (validated against the registry) and `resetOverride`.
- RLS and pgTAP tests cover every write rule: editors and owners with AAL2 write, viewers read everything, others read nothing. `events` also lets editors update (used later for branding, not here).
- `apps/manage` has the sign-in, MFA gate, event list and `EventShellPage` (children: none; an `h1`). `ManageShellComponent` hard-codes two menu items and a `readOnly` input. `SessionStore.memberships()` carries the caller's roles per event, used today for the read-only notice.
- `sym-markdown` (angular-core) renders organiser Markdown from the typed tree. `LABEL_DEFAULTS`, `labelParams` and `validateLabelOverride` live in `packages/domain`.
- Manage is online-only: its `CACHED_READS` is the network default and Dexie must stay out of its bundle. Its initial bundle is about 988 kB of a 1 MB error limit.

## Goals / Non-Goals

**Goals:** organiser editing of pages, FAQ, venues and label overrides, with the menu to reach them, using only the existing repositories and rules.

**Non-Goals:** see the proposal; also no change to repositories' behaviour or to any policy.

## Decisions

### 1. Routes and menu

`e/:slug` in manage becomes a parent (resolver and `EventShellPage` as layout) with lazy children: `''` (overview, a short summary with links), `pages`, `pages/new`, `pages/:id`, `faq`, `venues`, `wording`, and `**` to the overview. Lists link to edit routes so every form has an address that works after a reload. `ManageShellComponent` gets an `entries` input (`{ id, labelKey, icon, path | action }`, the same shape as the attendee `MenuEntry`, moved to one shared type) and an `activeId`. The two existing entries become configured actions placed last. Icons are Ionicons registered with `addIcons`, as in the attendee app.

*Alternative:* modals over one list page. Rejected: no deep links, harder to test, and long Markdown forms suit a page.

### 2. Who sees controls

A `canEdit` computed in the shell page from `SessionStore.memberships()` (editor or owner of the open event) is provided to the screens through an injectable `EditingStore`. Screens hide edit controls when false and show the existing `shell.manage.read_only` notice. This is display only: every write still goes through RLS, and a refusal (`42501`, zero rows) is shown as `content.error.not_allowed` or `labels.error.not_allowed`.

### 3. Data paths and state

All reads and writes use supabase-js through `CONTENT_REPOSITORY` and `LABELS_REPOSITORY` (RLS applies). No Drizzle, no Edge Function. A small `ContentEditorStore` in angular-core loads one kind for the open event, keeps the rows in a signal, and exposes `save`, `publish`, `move`, `remove`, each marking `busy` so a second press is ignored (a shared in-flight guard) and returning a `Result`. After a write it re-reads the kind rather than patching locally, so the list always shows what the database holds, including `updatedAt` and the order. It empties when another event opens, like the attendee content store, and ignores late answers for a closed event. There is no cache: manage reads the network.

### 4. Forms and validation

Forms are reactive-free signal forms with `ion-input` and `ion-textarea`. Before a request each form calls `validateContentFields` (or `validateLabelOverride`) and shows the reason as `content.error.*` / `labels.error.*`; the repository validates again. Failed saves keep the typed text. The Markdown body field shows a character count against `CONTENT_LIMITS` and a live preview in `sym-markdown`, so the organiser sees exactly how attendees will. Plain-text fields (venue name and address, titles) are interpolated as text, with `white-space: pre-line` for the address.

### 5. Reordering

Up and down buttons swap neighbours in the list and call `reorder(kind, eventId, ids)` with the full new order. The repository states this is not atomic (sequential updates) and that redoing it is safe; the store re-reads afterwards, so an interrupted call shows the real, valid order and the organiser can retry. Drag-and-drop is left for later. FAQ entries reorder within their group; groups reorder among groups.

### 6. FAQ screen

One screen: groups as sections, entries inside, with group and entry controls. Moving an entry uses a group picker limited to the event's groups (the database also rejects another event's group). A published entry in an unpublished group shows the notice `faq.manage.group_hidden`. Deleting a group opens a confirmation alert that names the number of entries.

### 7. Wording screen

The list is `LABEL_KEYS` minus organiser keys: a key is organiser-facing when any segment is `manage` (`manage.*`, `shell.manage.*`, `faq.manage.*`) or it is a save-error key (`content.error.*`, `labels.error.*`). (A unit test fails if a new `manage.*` key is missing a default, and one that lists the excluded namespaces.) Each row shows key, default, override, and the placeholders from `labelParams`. Editing opens an inline form; reset deletes the row. A filter shows changed labels only. The override set is read with `listOverrides` and re-read after each write.

### 8. Labels for the organiser screens

New keys under `manage.*` in `packages/domain/src/labels/manage.ts` (menu entries, headings, buttons, confirmations, empty states) plus `faq.manage.group_hidden`. They are registered with English defaults like every other key, and organiser screens resolve them with the event's resolver (so a future per-event wording of them stays possible) but they are not offered in the Wording screen.

### 9. Offline, realtime, storage

Manage is online-only. Offline, the screens show `shell.offline.title` and the forms keep their text; no outbox, no cache. No Realtime channels and no Storage buckets.

## Risks / Trade-offs

- **Manage bundle limit (988 kB of 1 MB)** → the menu and icons live in the initial chunk and pushed it to 1.02 MB; the manage budget was doubled (1 MB warning, 2 MB error) as for attendee.
- **Last write wins** when two organisers edit the same row → accepted for now; the list is re-read after each save and `updatedAt` is shown, so a stale form is visible. A conditional update on `updated_at` is a possible follow-up.
- **Reorder is not atomic** → documented in the repository; re-read after write, retry is safe.
- **Slug rename breaks saved attendee links** → noted in the editor with a label; the attendee app shows `pages.not_found`.
- **A viewer sees unpublished drafts** → intended by the specs and RLS (organisers read everything at AAL2).

## Migration Plan

No data or schema migration. Deploy the manage app. Rollback is reverting it; no data changes beyond what organisers wrote.
