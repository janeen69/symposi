## Context

See proposal.md for motivation. Current state, checked in the code:

- `ContentRepository.listContent(eventId)` already reads all four kinds through supabase-js, ordered by `sort_order`, `created_at`, `id`. Its per-kind `list` is private.
- `packages/offline` has a registry with `myEvents` (user scope) and `labels` (event scope). Pruning of event-scoped rows runs after a refresh of a table flagged `listsEvents`.
- `packages/angular-core` exposes `CACHED_READS` (default: network only) and the attendee app supplies the Dexie-backed version in `offline.providers.ts`. `ActiveEventStore` holds the one open event; `eventResolver` loads it before the route shows.
- `packages/content` parses Markdown to a tree; `sym-markdown` in `angular-core` renders it with templates. `buildFaqTree` orders groups and entries.
- `EventShellPage` renders `sym-attendee-shell` with a bottom tab bar holding one "switch event" tab, a sign-out button in the toolbar, and an `h1`.
- RLS and pgTAP tests for the four content tables already exist (add-event-content-pages). No schema change is needed.

## Goals / Non-Goals

**Goals:** a read-only event home and three content areas, all cache-first, all wording from label keys, no new tables.

**Non-Goals:** anything in the proposal's non-goals; a generic page builder; per-area refresh policies beyond the registry.

## Decisions

### 1. Routes: children of the event route, lazy-loaded

`e/:slug` becomes a parent route with the existing `eventResolver` and `EventShellPage` as the layout, and children `''` (home), `pages`, `pages/:pageSlug`, `faq`, `venues`, plus `**` redirecting to the home. The shell page renders a `<router-outlet>` inside `sym-attendee-shell`. Content pages use `loadComponent` so they are separate chunks. The attendee initial budget is doubled for now (decision 2), so this is no longer needed to stay in budget, but keeps the first load small. The resolver runs once for the parent, so moving between areas does not re-resolve the event.

*Alternative:* one page with area state in a signal. Rejected: no deep links, no back button, and everything in the initial chunk.

### 2. Side menu, configured entries

`AttendeeShellComponent` gets an `ion-menu` (overlay, no split pane: the attendee app is mobile-first) and an `ion-menu-button` in the toolbar; the bottom tab bar, the toolbar sign-out button and the old switch tab are removed. The page passes a list of entries:

```
{ id, labelKey, icon, path }    navigation: opens a route inside /e/{slug}, current one marked from the router
{ id, labelKey, icon, action }  action: 'switchEvent' | 'signOut'
```

Order is the configured order: Home, Info, FAQ, Venues, then Switch event, then Sign out last. `icon` is an Ionicon name (for example `home-outline`), registered with `addIcons` so only the icons the config uses are bundled; an unknown name renders no icon rather than failing. Icon names and ids are configuration, not attendee-facing text; labels stay keys: `nav.home` (new), `pages.title` (new), `faq.title`, `venues.title`, `shell.events.switch` and `shell.signout` (existing), plus `nav.menu` (new) for the menu button's accessible name. The menu closes when an entry is chosen. The testids `switch-event` and `sign-out` stay on the entries; they are inside the closed menu until it opens, so e2e opens it first.

The event list screen (outside an open event) keeps its own sign-out bar; the menu exists only inside an event.

*Alternative:* bottom tabs for the content areas. Rejected by the product owner: the menu scales to more areas (schedule, speakers) and can hold the account actions.

*Alternative:* `ion-split-pane` on wide screens. Not now: attendee is mobile-first; it can be added later without changing the entries.

### 3. Four cached tables, one fetch each, refreshed together

New registry entries, all `scope: 'event'`: `faqGroups`, `faqEntries`, `venues`, `infoPages`, each `staleMs` 30 minutes, `minRefreshMs` 30 s, `manualRefresh: true`, `mode: 'cache-first'`. `ContentRepository` gets public `listFaqGroups`, `listFaqEntries`, `listVenues` and `listInfoPages` (thin wrappers over the existing private `list`), and `listContent` is rebuilt from them so the manage app is unaffected.

A new `CachedReads.eventContent(eventId)` returns one `Live<EventContent>` that combines the four reads: `refreshing` is true while any is, `lastRefreshedAt` is the oldest of the four, `error` is the first error. `refreshEventContent(eventId)` calls `refresh` on all four, so the button makes four requests at most and each is individually rate-limited by the existing reader. The default `CACHED_READS` (network only) calls `listContent`.

Rows are stored with their `id` as the key, so the generic reader needs no change. Pruning needs no change either: it removes all event-scoped tables' rows for events that leave the `myEvents` list. A test proves it covers the four new tables.

*Alternative:* one `content` table holding a union of kinds. Rejected: it needs a kind in the key and a new fetcher shape in the reader for little gain, and the four tables mirror the database.

*Alternative:* one request that returns everything (an RPC or view). Rejected for now: a schema change for four small reads; revisit if request count matters.

**Consistency:** the four tables can briefly disagree (for example a new entry whose group has not arrived). `buildFaqTree` already drops an entry with no group, so the screen is always consistent, and the next refresh fixes the rest.

### 4. Data paths

All reads use supabase-js through `ContentRepository`, so RLS applies: members read published rows of published or live events, organisers (AAL2) read all, others read nothing. No Drizzle, no server code, no Edge Function. The apps do not filter for security: a stored set for an event the person cannot read is empty. Components never call Supabase; they use `CACHED_READS`.

### 5. Rendering organiser text

Page body, FAQ answer and venue notes go through `sym-markdown` (the typed tree). Venue name and address are interpolated as text, and the address has `white-space: pre-line` so line breaks show without any markup. No `innerHTML`, no `bypassSecurityTrust*`. An e2e test seeds `<script>` and `javascript:` content and checks nothing runs.

### 6. Home content and dates

The home shows the event name (from `EventSummary`), `home.intro` with `{{event}}`, and `home.dates` with `{{start}}`, `{{end}}` and `{{timezone}}`. Dates come from `startDate` and `endDate` (date-only strings) formatted with `Intl.DateTimeFormat` in the device locale, using the event's `timezone` for the zone name. If the dates are the same day, only one is shown (a second label key `home.date_single`). Time of day is not shown because the event has dates only.

### 7. Labels

New keys in `packages/domain/src/labels/content.ts` (the `home.*`, `nav.*` and `pages.*` namespaces): `nav.home`, `pages.title`, `pages.back`, `home.intro`, `home.dates`, `home.date_single`. Existing keys are reused for FAQ, venues, empty states and refresh. Placeholders follow the registry rule that an override may use only the parameters in its default.

### 8. Offline and sync

Cache-first reads as in the data-cache spec. First visit online: rows arrive and are stored. Later visits, online or not, show stored rows at once; a stale set refreshes in the background with the indicator. Offline with nothing stored shows `shell.offline.title`. No outbox operations (no writes). The existing foreground and reconnect refresh covers stale content tables too, since the coordinator walks the registry. Images are not involved.

### 9. Realtime and Storage

None. No channels, no buckets.

## Risks / Trade-offs

- **Four requests per refresh** → acceptable at this size; each is cheap and rate-limited; an RPC can replace them later without touching screens.
- **Tables briefly inconsistent** → handled by the FAQ tree dropping orphans; other kinds are independent.
- **Bundle budget** → the attendee initial budget is doubled (warning 1 MB, error 2 MB) so Ionic components such as the menu can be used; the size is still checked at build, and content pages stay lazy. A doubled budget can hide growth, so the figure is revisited once the app has more screens.
- **Menu hides sign-out and switch** → they are one tap behind the menu button, which is the same place for every event; the menu button has an accessible name.
- **A person sees stale content up to 30 minutes** → the refresh button and the foreground refresh; the stale time is one registry line.
- **Slug of an unpublished page may linger in a bookmark** → the page shows `pages.not_found`.

## Migration Plan

No data migration. Ship with the app; the new tables appear in IndexedDB on first read. The Dexie schema stores rows by `[table+scopeId+id]` for any registered table, so no version bump is needed (confirmed by a test that opens a database created before this change). Rollback is reverting the app; stale rows for the new tables are removed at sign-out.
