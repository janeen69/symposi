# Design

## Context

The foundation provides what access control needs: `private.is_organiser(event, min)` (AAL2 enforced), the `events` visibility policies, `private.set_updated_at()` and the guard-trigger pattern used for `events` and `event_labels`. The label system gives page headings a home. `packages/data-access` exists with `LabelsRepository` and the `Result` convention. There are no apps. The new risk is organiser-written text shown to every attendee: whatever renders it must be unable to execute it. See proposal.md for scope.

## Goals / Non-Goals

**Goals:**
- Four content types with identical, tested access rules.
- Formatted text that is safe by construction, not by remembering to sanitise.

**Non-Goals:**
- Angular, editors, images, navigation configuration, offline cache implementation.

## Decisions

### 1. Tables

Every table has these columns: `id uuid pk`, `organisation_id`, `event_id` (tenant columns), `sort_order int not null default 0 check (>= 0)`, `is_published boolean not null default false`, `updated_by uuid null` (fk `auth.users` on delete set null), `created_at`, `updated_at`. Every table has the composite fk `(organisation_id, event_id)` to `events (organisation_id, id)` on delete cascade, and an index on `event_id` (covering the per-event read) and on `organisation_id`.

| Table | Own columns | Constraints |
|---|---|---|
| `faq_groups` | `title` | non-blank, at most 120; `unique (event_id, id)` (target of entries); unique index on `(event_id, lower(btrim(title, ' ' || chr(9) || chr(10) || chr(13))))` |
| `faq_entries` | `group_id`, `question`, `answer_md` | composite fk `(event_id, group_id)` to `faq_groups (event_id, id)` on delete cascade; question non-blank, at most 300; answer non-blank, at most 10000; index `(event_id, group_id)` |
| `venues` | `name`, `address` null, `notes_md` null | name non-blank, at most 120; address and notes null or non-blank, at most 500 and 10000; unique index on `(event_id, lower(btrim(name, ' ' || chr(9) || chr(10) || chr(13))))` |
| `info_pages` | `slug`, `title`, `body_md` | slug matches `^[a-z0-9]+(-[a-z0-9]+)*$`, at most 60; title non-blank, at most 160; body non-blank, at most 20000; `unique (event_id, slug)` |

"Non-blank" is `col ~ '[^[:space:]]'`, and title and name uniqueness trims spaces, tabs and line breaks (`btrim` alone strips only spaces, as found twice while building the label system and this change). Control characters are rejected by the client-side validators, not the database, so the database accepts any text but bounds it.

**RLS** on all four tables, enabled, one explicit policy per operation, none for `anon`:

| Operation | Policy |
|---|---|
| select | `private.is_organiser(event_id) or (is_published and exists (select 1 from public.events e where e.id = event_id))`; for entries also `and exists (select 1 from public.faq_groups g where g.id = group_id)` |
| insert, update, delete | `private.is_organiser(event_id, 'organiser_editor')` |

The `events` subquery runs as the caller, so content follows event visibility exactly (published or live, membership). The `faq_groups` subquery runs under that table's own select policy, so an attendee only matches a group they may see (published, event visible), which makes "entry shows only if its group is published" fall out without a join of our own. A shared TypeScript helper builds the four policy sets so they cannot drift.

**Triggers** on all four tables: `private.guard_event_content()` (`before insert or update`) sets `updated_by` from `auth.uid()` for end users, ignoring client input, and rejects any change to `event_id` or `organisation_id` (errcode 42501); `private.set_updated_at()`. Contexts with no end user are exempt, as for `events` and `event_labels`. An entry's `group_id` may change; the composite key keeps it inside the event.

### 2. Data paths
Everything uses supabase-js under RLS through `ContentRepository`. No Edge Function, no privileged connection, no `service_role`. As with labels, RLS hides rows rather than failing, so a forbidden update or delete matches zero rows; the repository re-reads to tell "denied" from "nothing there" and documents that a caller who cannot read the row gets the no-op.

### 3. Safe formatted text
Organiser Markdown is stored as written. Safety comes from how it is read:

- `packages/content` parses it with a small hand-written parser into a tree: blocks (`paragraph`, `heading` level 3 or 4, `list` ordered or not) of inline nodes (`text`, `break`, `strong`, `em`, `code`, `link`). There is no node type for HTML, images or anything else, so such input can only end up as `text`.
- Apps render the tree with templates (Angular text interpolation and `*ngFor` over nodes). They never bind markup with `[innerHTML]`. There is nothing to sanitise because no markup string exists.
- Links become `link` nodes only for absolute `https`, `http`, `mailto` and `tel` addresses matched strictly (no surrounding whitespace, control characters, quotes or angle brackets, no entity decoding); everything else is literal text. Link nodes carry `external: true` so apps add `rel="noopener noreferrer"`.
- `toEscapedHtml(tree)` exists for contexts without templates (print, email later): every text value is escaped and links get `rel="noopener noreferrer nofollow"`.
- `toPlainText(tree)` serves previews and search.

Alternatives rejected: a Markdown library producing HTML plus a sanitiser (two components that must stay in step, large attack surface, and HTML ends up in the DOM); sanitised rich HTML (largest surface). A hand-written parser for a deliberately small grammar is easier to reason about and to test exhaustively. Known limitations: parentheses inside a URL end the link early, and nested lists and tables are literal text.

Bounds: the database limits input to 20000 characters, and the parser spends a fixed budget of failed construct attempts per block, after which the rest of the block is literal text, so unmatched-marker input cannot go quadratic.

### 4. Packages

| Package | Contents |
|---|---|
| `packages/domain` | `CONTENT_LIMITS`, `SLUG_PATTERN`, `validatePlainText`, `validateMarkdownSource`, `validateSlug` (reasons `empty`, `too_long`, `control_chars`, `line_breaks`, `bad_slug`); label keys for the page headings, empty states and `content.error.*` |
| `packages/content` (new) | Markdown parser, tree types, `toPlainText`, `toEscapedHtml`, `buildFaqTree(groups, entries)` and the ordering helper `sortContent` |
| `packages/data-access` | `ContentRepository`: `listContent(eventId)` returning the whole set, create, update, delete for each type, `setPublished`, `reorder` |

A unit test compares the limits and patterns in `packages/domain` with the migration SQL, as for labels.

### 5. Ordering and reordering
`sort_order` has no uniqueness, so inserting and moving never conflict; readers order by `(sort_order, created_at, id)`. `reorder(kind, eventId, ids)` assigns `0..n-1` with one update per row, in sequence. It is not atomic: an interrupted reorder leaves a valid but mixed order that the organiser can redo. Acceptable for an editing tool; an atomic version would need a database function and is not worth the exposed surface yet.

### 6. Offline and sync
Attendees only read. The cacheable unit is one event's complete visible content (the four lists), read by `listContent` in four parallel requests and replaced wholesale on every successful pull, so unpublished or deleted rows vanish with no tombstones. Every row has `updated_at` for the offline layer's staleness bookkeeping. Staleness and storage belong to `packages/offline`. No outbox operations: organisers edit online. After revocation pulls return nothing and the offline layer clears the event from the membership signal.

### 7. Realtime and Storage
None. No Storage buckets; images are a later change.

### 8. Testing
- pgTAP: every operation for every role at AAL1 and AAL2, other event and organisation, anonymous, draft rows, unpublished groups, event status, constraints, uniqueness, cascades, triggers, for all four tables.
- Unit: parser grammar, an XSS corpus (script and event-handler tags, entities, `javascript:` and obfuscated schemes, attribute injection, protocol-relative links), pathological input timing, escaped rendering, validators, the FAQ tree, the repository with a fake client.
- Integration (real stack): organisers write and publish through the repository, attendees read through it, denial cases, markup written by an organiser coming back as text nodes.

## Risks / Trade-offs

- [An app binds the rendered result with `[innerHTML]`] → there is no HTML string to bind (the tree), `toEscapedHtml` escapes everything, and the package guide forbids `innerHTML`; a first-app review item.
- [Hand-written parser bugs] → a small grammar, an XSS corpus, pathological-input tests, and the structure makes unsafe output impossible (no HTML node type).
- [Link edge cases, such as parentheses inside URLs] → documented limitation; links fall back to literal text, which is safe.
- [Non-atomic reorder] → accepted, see above.
- [Four content types duplicate policy code] → one shared policy builder and one generic repository path.
- [Group delete cascades to entries] → confirmed in the spec; the editor UI should ask for confirmation.

## Migration Plan

New tables, policies and triggers via migrations, no data to move. Nothing existing changes. Rollback before first deploy is squashing unmerged migrations; after deploy, a forward migration.

## Open Questions

- Whether later changes need a navigation menu that references pages by slug. It would add a table or column, not change these specs.
