# Proposal

## Why

Attendees need the event's reference content: an FAQ, venue details and general information pages such as About or Wi-Fi. The project rules say all page copy is stored per event and edited by organisers, but only UI labels exist so far. The previous app had these pages, and organiser-written text shown to every attendee needs a deliberate safety design before any app renders it.

## What Changes

Delivers one capability: **organisers publish per-event FAQ, venue and information content that attendees read, with safe formatted text.**

- Four tables: `faq_groups`, `faq_entries`, `venues`, `info_pages`, each tenant-scoped with composite foreign keys, ordering, a published flag and last-modified data.
- Shared RLS: organiser editors and owners (AAL2) write; organisers read everything; attendees and speakers read published rows of events they can see; everyone else gets nothing. An FAQ entry shows only if its group is published too.
- Limited Markdown (paragraphs, line breaks, bold, italic, code, lists, small headings, allow-listed links) parsed by `packages/content` into a safe tree, never into HTML. Apps render the tree with templates; raw HTML and images are shown as literal text.
- `ContentRepository` in `packages/data-access`: list, create, update, delete, reorder, publish and unpublish.
- Validation in `packages/domain` for lengths, control characters and slugs; label keys for the pages' headings and empty states.

## Capabilities

### New Capabilities
- `content/event-content`: rules shared by all four content types: visibility, writing, publishing, ordering, provenance, tenancy, offline set.
- `content/faq`: groups and entries, moving entries, deleting groups.
- `content/venues`: venue name, address and notes.
- `content/info-pages`: titled pages with unique per-event slugs.
- `content/rich-text`: the Markdown subset, link rules and what is never rendered as markup.

### Modified Capabilities
<!-- None. -->

## Impact

- **Packages**: `packages/db` (four tables, migrations), `packages/domain` (limits, validators, label keys), new `packages/content`, `packages/data-access` (new repository).
- **Apps**: neither exists. `apps/manage` will edit content; `apps/attendee` will render the tree.
- **Supabase**: migrations and pgTAP tests. No Edge Functions, Realtime channels or Storage buckets.
- **Private platform repo**: nothing required.

## Security and privacy

- Stored organiser text is rendered as text or as a parsed tree, never as HTML. Dangerous link schemes become plain text, and a test corpus of XSS vectors runs against the parser.
- Policies are tested for each role, AAL1 organiser, other event and organisation, draft rows, unpublished groups and anonymous.
- No personal data is stored. `updated_by` is cleared if the editing account is deleted.

## Open decisions and assumptions

- **Formatting** (decided): limited Markdown to a tree, no HTML anywhere.
- **Images** (decided): none; venue maps need a later storage change.
- **Draft state**: assumed every row has its own `is_published`, defaulting to draft, on top of event status.
- **Reordering**: assumed best-effort sequential updates are acceptable (not atomic) for an organiser tool.
- **Cascade**: assumed deleting a group deletes its entries.

## Non-goals

- Editor screens, rendering components and navigation menu configuration.
- Images, attachments and venue maps.
- Announcements, known issues, search, translations, version history and scheduled publishing.
- Offline cache implementation (`packages/offline`); this change fixes the shape to cache: one event's whole published set, replaced wholesale.
- Imports from other systems.
