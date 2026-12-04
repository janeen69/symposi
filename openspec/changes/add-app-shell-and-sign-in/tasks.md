# Tasks

Prerequisites already in place: tenancy, access, auth, labels and content changes; `provideSymposi()`; dev smoke screens; the Playwright setup in `e2e` with Mailpit. This change adds no tables, policies or migrations, so there are no database or pgTAP tasks; the existing pgTAP suite is re-run at the end to confirm nothing regressed.

## 1. Labels (`packages/domain`)

- [x] 1.1 Add `packages/domain/src/labels/shell.ts` with `shell.*` keys and English defaults for: sign-in (title, email field, send code, code field, verify, Google button, sign-out), event list (title, `shell.events.empty_state`, switcher), `shell.not_found.title` and body, `shell.manage.no_access`, `shell.offline.title`, MFA enrolment and challenge text (instructions, secret, code field, confirm), `shell.error.generic` and `shell.error.not_allowed`; spread into `LABEL_DEFAULTS`; verify the registry self-check passes
- [x] 1.2 Extend the spec drift test so every `shell.*` and `auth.*` key mentioned in `specs/app-shell/event-entry/spec.md` is defined; verify it fails when a key is removed and passes when restored

## 2. Events repository (`packages/data-access`)

- [x] 2.1 Add `EventsRepository` with `listMine({ statuses? })` and `findBySlug(slug)` returning `Result<T>` and camelCase `EventSummary` (including colours, excluding image paths), mapping errors to `shell.error.*`; verify unit tests with a fake client cover success, empty, a denied read, a thrown failure and the status filter being sent
- [x] 2.2 Return `findBySlug` as a list so two events sharing a slug can be told apart; verify a unit test covers zero, one and two matches
- [x] 2.3 Add integration tests against the local stack: an attendee sees only published or live events of their memberships; a draft event is not listed for an attendee but is for its AAL2 organiser; an AAL1 organiser gets no organiser-only events; a sibling organisation's event and an unknown slug both return no rows; a revoked membership drops the event; verify `npm run test:integration` passes
- [x] 2.4 Run `npm run check:service-role` and confirm the new repository is not imported from outside `packages/` by anything other than injected tokens; verify both pass

## 3. Angular glue (`packages/angular-core`)

- [x] 3.1 Add the `EVENTS_REPOSITORY` token to `provideSymposi()`; verify the existing `symposi.spec.ts` is extended and passes
- [x] 3.2 Implement `safeReturnPath()` and its unit tests (relative paths accepted; absolute, protocol-relative, scheme, backslash and control-character inputs refused; fallback to `/`); verify the tests pass
- [x] 3.3 Implement `SessionStore` (signals `status`, `assurance`, `memberships`; stored-session start-up; refresh when online; reaction to sign-out elsewhere; no data calls while expired and offline) with unit tests using a fake `AuthClient`; verify they cover signed out, signed in, expired offline then back online, and sign-out in another tab
- [x] 3.4 Implement `requireSession`, `requireAal2` and `eventResolver` with unit tests covering redirect with `returnTo`, enrol and challenge routing from `mfaStep()`, an attendee-only user in manage, not-found equal for unknown and unreadable slugs, and the ambiguous-slug route; verify they pass
- [x] 3.5 Add `EventLocator` with the path implementation (`/e/:slug`); verify unit tests for parsing and building URLs including odd slugs

## 4. Shared UI (`packages/ui`)

- [x] 4.1 Generate the library with Nx (tag `type:ui`, module boundaries allowing apps to import it, forbidding it from importing `@supabase/*`, `data-access` or either app); verify `npx nx lint ui` and a deliberate forbidden import is rejected
- [x] 4.2 Implement `applyEventTheme()` (validated `#rrggbb`, Ionic variable derivation, contrast fallback, set on the shell element only) with unit tests for valid, invalid and low-contrast colours and for no leakage to `:root`; verify they pass
- [x] 4.3 Implement `SignInComponent` (email, code, Google; label-driven; emits events, no data access), `MfaEnrolComponent` and `MfaChallengeComponent` (renders the secret as text and the QR code image that Supabase Auth already returns with the enrolment, so no QR library and no external service); verify component tests cover each state and that no text is hard-coded
- [x] 4.4 Implement `AttendeeShellComponent` (header and tab-bar placeholder, 360px) and `ManageShellComponent` (`ion-split-pane` from 1024px, collapsible menu below); verify component tests assert the split-pane `when` value and the menu toggle
- [x] 4.5 Implement `EventListComponent` and `NotFoundComponent`; verify component tests for empty, one, many and offline states

## 5. Attendee app (`apps/attendee`)

- [x] 5.1 Wire routes: `/sign-in`, `/` (event list, auto-open when exactly one), `/e/:slug` (shell with `eventResolver`), chooser route; keep `/dev/smoke` dev-only; verify router unit tests for each route and guard
- [x] 5.2 Load per-event label overrides and apply the event theme when an event resolves; clear event, labels and theme before the next event loads; verify a unit test that switching A to B leaves no A data or colours
- [x] 5.3 Show the offline state from the stored session without any data request; verify a unit test that no repository call is made while expired and offline, and that one happens after reconnect
- [x] 5.4 Verify the service worker config still serves the shell at `/e/*` deep links (navigation fallback), by checking `ngsw-config.json` and the existing PWA e2e

## 6. Manage app (`apps/manage`)

- [x] 6.1 Wire routes: `/sign-in`, `/mfa/enrol`, `/mfa/challenge`, `/` (event list behind `requireAal2`), `/e/:slug` (split-pane shell); verify router unit tests including the viewer role seeing no edit entry points
- [x] 6.2 Show `shell.manage.no_access` for a user who holds no organiser role; verify a unit test
- [x] 6.3 Apply the event theme and load label overrides after the event resolves; verify a unit test mirroring 5.2

## 7. End-to-end (`e2e`)

- [x] 7.1 Attendee: sign in by emailed code from Mailpit, land on the single event, deep link `/e/spring-summit` while signed out returns there after sign-in, wrong code shows the error, sign-out returns to sign-in; verify `npm run test:e2e` passes these
- [x] 7.2 Attendee: a user with two events sees the list and switches, with the second event's name and no first-event content; an unknown slug and another organisation's slug show the same not-found; verify the tests pass
- [x] 7.3 Attendee viewport at 360px has no horizontal scroll, and an offline reload with a stored session still shows the shell (Playwright offline mode); verify both pass
- [x] 7.4 Manage: the demo organiser is sent to enrol, enrols a TOTP factor (secret read from the page, code computed in the test), reaches the event list, signs out and back in to the challenge; an attendee-only user sees `shell.manage.no_access`; verify the tests pass
- [x] 7.5 Manage at 1280px shows the side menu and at 800px collapses it; verify the test passes
- [x] 7.6 Tamper test (an integration test, since it needs no browser): with an AAL1 organiser session, a direct organiser query and write through the repositories are denied even if the UI gate is bypassed; verify it passes

## 8. Documentation and final checks

- [x] 8.1 Add `packages/ui/CLAUDE.md` (what belongs here, the no-data-access rule, theming and label-driven text) and update the root `CLAUDE.md` "Where things live" and the apps notes; verify each documented command runs as written
- [x] 8.2 Update `docs/local-development.md` with the real sign-in and `/e/{slug}` URLs and `docs/platform-repo-handover.md` with the Auth redirect allow-list and slug guidance; verify the steps work on a clean local stack
- [x] 8.3 Run `npx nx run-many -t build lint test typecheck`, `npm run check:bundles` after the build, `db:test`, `test:unit`, `check:service-role`, `test:integration` and `test:e2e`; verify all pass and no `@supabase/*` import appears in either app
- [x] 8.4 Run `openspec validate add-app-shell-and-sign-in --strict`; verify it passes

## Workflow follow-up

- Archive the change after review, and update `openspec/config.yaml` so the event URL open decision records `/e/{slug}`.
- Next change: `add-attendee-event-home`, which fills the event shell with branding, info pages, FAQ and venues.
