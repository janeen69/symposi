## Why

The attendee app can sign a person in, route them to `/e/{slug}` and cache their event list, but an opened event shows only its name. The content organisers can already publish (information pages, FAQ, venues) has no screen. This change is the first vertical slice that proves the whole stack for a real attendee: database, repository, offline cache and screens, with no new tables.

## What Changes

- An **event home** at `/e/{slug}`: the event name and branding, its dates in event-local time with the zone labelled, an intro line, and links to the content areas.
- In-event navigation in a **side menu** opened from a menu button in the header: Home, Info, FAQ and Venues, then **Switch event** and **Sign out** at the bottom. Each entry is configuration (label key, route or action, and an Ionicon name); the app supplies the list and the shell renders it. The bottom tab bar is removed, and Switch event and Sign out leave the header.
- **Information pages**: a list at `/e/{slug}/pages` and a page at `/e/{slug}/pages/{pageSlug}`, rendered from Markdown.
- **FAQ** at `/e/{slug}/faq`: published groups with their published entries, expandable.
- **Venues** at `/e/{slug}/venues`: name, address as plain text with line breaks, and Markdown notes.
- Event content is read through the offline cache: four new registry tables (FAQ groups, FAQ entries, venues, information pages), refreshed together, with a refresh indicator and a rate-limited refresh button.
- `ContentRepository` gets public per-kind read methods so each cached table has its own fetcher.
- New label keys with English defaults for navigation, the home intro and dates.

## Capabilities

### New Capabilities
- `app-shell/event-home`: the event home, the configured side menu, and switching event and signing out from it.
- `app-shell/event-content-screens`: the information page, FAQ and venue screens for attendees, including empty, not-found and offline behaviour.

### Modified Capabilities
- `offline/data-cache`: adds the requirement that an event's content is cached per table, refreshed together, and removed with the event's other data.

## Non-goals

- Editing content (organiser screens in `apps/manage`; a later change).
- Logo and banner images (no Storage bucket yet).
- Sessions, speakers, schedule, bookmarks, polls, notifications, search.
- Delta sync, an outbox, or any offline write (all reads here).
- Realtime updates of content.
- A configurable home layout: the menu entries are fixed in the app config, the wording is not.

## Impact

- **Apps:** `apps/attendee` only (routes, pages). `apps/manage` is untouched and must still not bundle Dexie.
- **Packages:** `packages/data-access` (public read methods), `packages/offline` (registry entries), `packages/domain` (label keys, cache keys), `packages/angular-core` (cached reads for content, content pages' shared pieces, Markdown renderer reuse), `packages/ui` (attendee shell side menu with configured icons, small presentational components).
- **Database:** none. Existing RLS and pgTAP tests for FAQ, venues and pages already cover who can read what; this change adds no table.
- **Bundle:** the attendee initial-bundle budget is doubled for now (warning 1 MB, error 2 MB) so Ionic components can be used freely. The new pages stay lazy-loaded routes. Manage keeps its budget.

## Security and privacy

Read-only. Visibility is decided by existing RLS: only members of a published or live event read its published content, and an unpublished group hides its entries. The apps never filter for security. Organiser text is rendered only from the `packages/content` tree with templates, never as markup. Cached content is removed when the event leaves the person's list, on sign-out and on a change of user (existing cache behaviour, extended to the new tables).

## Assumptions and open decisions

- No open decision is touched. The feedback form and booth-staff eligibility are not involved.
- Assumed: one content refresh covers all four tables, and a stale time of 30 minutes suits content that changes rarely; the registry can tune it later.
- Assumed: the private platform repo needs nothing.
