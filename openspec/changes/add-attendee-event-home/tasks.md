## 1. Database

- [ ] 1.1 Confirm no schema change is needed: the four content tables, their RLS and pgTAP tests exist (add-event-content-pages). Record "no migration" in the change notes; do not generate one.

## 2. Tests (pgTAP)

- [ ] 2.1 Check the existing pgTAP files already prove, for each of the four tables, that a member reads only published rows of a published or live event, that an unpublished group hides its entries, and that a non-member, another event's member and anonymous read nothing. Add a case only if one is missing; never loosen one.

## 3. Domain and labels

- [ ] 3.1 Register `nav.home`, `pages.title`, `pages.back`, `home.intro` (`{{event}}`), `home.dates` (`{{start}}`, `{{end}}`, `{{timezone}}`) and `home.date_single` in `packages/domain/src/labels/content.ts`, with English defaults, and update the label-registry tests.

## 4. Data access

- [ ] 4.1 Add public `listFaqGroups`, `listFaqEntries`, `listVenues` and `listInfoPages` to `ContentRepository`; rebuild `listContent` from them. Unit-test ordering, error mapping and that manage's use is unchanged.

## 5. Offline cache

- [ ] 5.1 Add `faqGroups`, `faqEntries`, `venues` and `infoPages` to the registry (event scope, 30 min stale, 30 s minimum, manual refresh, cache-first) and extend the registry tests.
- [ ] 5.2 Test that pruning on a refreshed event list removes all four tables' rows for an event that leaves the list, that sign-out and a user change empty them, and that a database created before this change opens without a version bump.
- [ ] 5.3 In `packages/angular-core`, add `eventContent(eventId)` and `refreshEventContent(eventId)` to `CachedReads` (combined `Live<EventContent>`: refreshing if any is, oldest `lastRefreshedAt`, first error) with a network-only default using `listContent`; implement them in `apps/attendee/src/app/offline.providers.ts`. Unit-test both implementations, including two stale tables causing one request each.

## 6. UI: attendee app

- [ ] 6.1 Make `e/:slug` a parent route (resolver and `EventShellPage` as layout) with lazy children `''`, `pages`, `pages/:pageSlug`, `faq`, `venues` and `**` redirecting to the home. Update the route tests.
- [ ] 6.2 Replace the tab bar, toolbar sign-out and switch tab in `sym-attendee-shell` with an `ion-menu` and menu button (accessible name `nav.menu`), rendering entries from config `{ id, labelKey, icon, path | action }`: Home, Info, FAQ, Venues, then Switch event and Sign out last, keeping `data-testid="switch-event"` and `sign-out`. Register the used Ionicons with `addIcons`; an unknown icon shows no icon. Close the menu on selection and mark the current area from the router. Check 360px with no horizontal scrolling. Keep the event list screen's own sign-out bar.
- [ ] 6.3 Build the event home page: name, `home.intro`, `home.dates` (event timezone, same-day case), links to the areas, and the refresh indicator and button.
- [ ] 6.4 Build the information page list and page screens (`pages.empty_state`, `pages.not_found`, `pages.back`) using `sym-markdown`.
- [ ] 6.5 Build the FAQ screen with `buildFaqTree`, published groups with at least one published entry, expandable entries, `faq.empty_state`.
- [ ] 6.6 Build the venues screen: name and address as text with `white-space: pre-line`, `venues.address_heading`, Markdown notes, `venues.empty_state`.
- [ ] 6.7 Add component tests for each screen: empty, populated, offline with nothing stored, offline with stale rows, and hostile text (`<script>`, `javascript:`, `<b>` in an address) staying literal.
- [ ] 6.8 Confirm there is no `innerHTML` or `bypassSecurityTrust*` in the new code, and that `npm run check:bundles` and the production build (with the new budget from 6.9) still pass.

- [ ] 6.9 Double the attendee initial-bundle budget in `apps/attendee/project.json` (both build configurations that carry it): warning 500kb to 1mb, error 1mb to 2mb. Leave the per-component style budgets and the manage app unchanged, and note the change in the config comment or the commit.
- [ ] 6.10 Add component tests for the menu: order, icons, unknown icon, Switch event and Sign out last, closes on selection, current area marked.

## 7. UI: manage app

- [ ] 7.1 No manage screens. Confirm `check:bundles` still fails if Dexie reaches the manage bundle, and manage's tests and build pass.

## 8. End-to-end (Playwright)

- [ ] 8.1 Seed published content (and an unpublished group with a published entry, a hostile page body, a venue with a multi-line address) for a live event and a second event.
- [ ] 8.2 Test: a member opens home, moves through the four areas from the menu, reads a page, an FAQ answer and a venue; unpublished items are absent; hostile text is literal and nothing runs.
- [ ] 8.3 Test: after one online visit, going offline and reopening each area shows the content with no content requests; a first visit offline shows `shell.offline.title`.
- [ ] 8.4 Test: a non-member and a member of another event get the not-found state for `/e/{slug}/faq`; a removed membership removes the stored content (IndexedDB rows).
- [ ] 8.5 Test with the page clock: stale content refreshes in place with the indicator; the refresh button is refused inside 30 seconds; unpublishing a venue removes it after a refresh.
- [ ] 8.7 Update the existing attendee e2e tests that use `sign-out` and `switch-event` to open the menu first.
- [ ] 8.6 Test: switching from event A to event B shows none of A's name, colours or content.

## 9. Docs and finish

- [ ] 9.1 Update `CLAUDE.md` "Where things live" and `packages/offline/CLAUDE.md` for the new tables and `eventContent`.
- [ ] 9.2 Run lint, unit, pgTAP and Playwright tests, `nx run-many -t build lint test typecheck`, `check:service-role`, `check:bundles`; regenerate DB types (expect no diff); run `openspec validate add-attendee-event-home --strict`.
