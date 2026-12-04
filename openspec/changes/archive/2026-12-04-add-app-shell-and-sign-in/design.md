# Design

## Context

- Both apps are placeholders: a home page and dev-only `/dev/smoke`. `provideSymposi()` in `packages/angular-core` already provides one Supabase client, `AuthClient`, and the labels and content repositories as injection tokens.
- `packages/auth` is framework-agnostic and returns `Result<T>` with label keys. `getStoredSession()` works offline; `mfaStep()` and `roleHints()` are display hints.
- `events` is readable by organisers of the event (any status) and by members of `published` or `live` events (`events_select_organisers`, `events_select_participants`). There is no anonymous read, so nothing about an event is visible before sign-in.
- `events.slug` is unique per organisation only. Branding columns exist (`primary_colour`, `accent_colour`, `logo_path`, `banner_path`); no Storage bucket exists.
- `packages/ui` is named in the project layout but does not exist yet.

See proposal.md for scope and the resolved `/e/{slug}` decision.

## Goals / Non-Goals

**Goals:**
- Real sign-in, guards, event routing, switching, MFA gate and shells in both apps, with no direct Supabase calls from components.
- Keep the auth and event state in one place per app so later changes (offline, event home) plug in without rework.

**Non-Goals:**
- No database change, no new tables, no Storage buckets, no Realtime.
- No Dexie or outbox. Events are fetched online; only the session is offline-aware.

## Decisions

### 1. Data paths: supabase-js with RLS only

| Path | Mechanism | Who may |
|---|---|---|
| Sign-in, sign-out, TOTP | `AuthClient` (supabase-js Auth) | anyone |
| List my events | `EventsRepository.listMine()` selecting `events` | RLS: organisers (any status), participants (published or live) |
| Load one event by slug | `EventsRepository.findBySlug(slug)` | same policies |
| My memberships (for hints) | existing `event_memberships` select | own rows only |

No server-side Drizzle and no Edge Function is added. Nothing in this change bypasses RLS, so there is no caller role to re-check on the server. Each data path above has a pgTAP case already (tenancy and access specs); this change adds repository-level tests, not new policies.

`EventsRepository` returns `Result<T>` with `shell.error.*` label keys, mirrors `ContentRepository`, and exposes camelCase types (`EventSummary`: `id`, `organisationId`, `slug`, `name`, `status`, `startDate`, `endDate`, `timezone`, `primaryColour`, `accentColour`).

The attendee app filters its list to `published` and `live` in the repository query, because a person who is both an organiser and an attendee also sees drafts. That filter is a display choice, not authorisation.

### 2. Auth state: one signal-based service per app, in `packages/angular-core`

`SessionStore` wraps `AUTH_CLIENT` and exposes signals: `status` (`starting`, `signedOut`, `signedIn`, `expired`), `assurance`, `memberships`. Start-up calls `getStoredSession()` first, so the shell renders offline, then `getSession()` when online. It listens to the Auth state-change event to react to sign-out in another tab.

Alternative: put the store in each app. Rejected: both apps need identical behaviour and the private platform app will too.

### 3. Guards

Functional guards in `packages/angular-core`:
- `requireSession`: signed out leads to `/sign-in?returnTo=<path>`.
- `requireAal2` (manage only): uses `mfaStep()` to route to `/mfa/enrol` or `/mfa/challenge`.
- `eventResolver`: loads the event by slug through `EventsRepository`; a missing result and a denied result are the same `null`, rendered as the not-found page. Ambiguous slugs (rows in two organisations) route to a chooser.

Guards only improve navigation. The database already denies the data, and tests assert it (see tasks).

`returnTo` is validated by one pure function `safeReturnPath()`: must start with a single `/`, must not start with `//` or contain a scheme, backslash or control characters; otherwise it falls back to `/`.

### 4. Routes

```
attendee                         manage
/sign-in                         /sign-in
/                (event list)    /mfa/enrol   /mfa/challenge
/e/:slug         (event shell)   /            (event list, needs AAL2)
                                 /e/:slug     (event shell, split pane)
/choose-event?slug=  (ambiguous)
```

The chooser lives at `/choose-event` (not `/e/choose`, which would collide with an event whose slug is `choose`); it opens the chosen event as `/e/{slug}?org={organisationId}`, and the resolver uses `org` to pick one. The event shell is a layout route with `eventResolver`; child routes arrive in later changes. Placeholder child: a landing page showing the event name. The attendee shell keeps one event in memory at a time; switching clears the event signal and theme before the next resolves, so nothing leaks between events.

An `EventLocator` interface (`slugFromUrl()`, `urlFor(slug)`) hides the scheme. Only the path implementation is built, so subdomains remain possible later.

### 4a. Decisions made while building (they refine the above)

- **Pages shared by both apps live in `packages/angular-core/src/lib/pages`** (sign-in, MFA, event list, chooser), composing `packages/ui` components. `packages/ui` stays presentation-only (lint-enforced); each app keeps only its event shell page and, in manage, the no-access page.
- **The event list is loaded by a resolver** (`eventListResolver`), which also redirects an attendee with exactly one event before any page exists. Redirecting from inside the page left the list stacked under the event page. The page reloads only to recover (session refreshed, or the network returned).
- **Ionic reuses pages it has left**, so pages reset their state in `ionViewWillEnter()` (see `packages/ui/CLAUDE.md`).
- **`SessionStore` reports signed in only after memberships and assurance have loaded**, so a guard that runs on the change never sees an empty list.
- **`EventsRepository.listMyMemberships()` filters by the signed-in user.** Organisers can read every membership of their events, so relying on RLS alone gave a viewer the roles of other people.
- **The manage app root has no menu.** The split pane belongs to the event shell, so sign-in and MFA screens have none.
- **MFA QR code:** Supabase returns the QR as an SVG image with the enrolment, so no QR library is added.
- **Offline e2e:** the production build used for offline tests needs the local Supabase settings, so the attendee `build` target has an `e2e` configuration.

### 5. Google and return targets

`signInWithGoogle(redirectTo)` redirects to the app origin with PKCE. The intended `returnTo` is kept in `sessionStorage` under a fixed key before the redirect, read once after the session is established, validated by `safeReturnPath()`, and removed. Hosted Auth must allow the origin and `/` return URL (platform handover note).

### 6. Pre-sign-in labels and theme

Unauthenticated users cannot read `event_labels` (RLS), so sign-in and MFA pages use registry defaults through the existing resolver with no overrides and the neutral theme. After the event loads, the attendee and manage shells load overrides with `LabelsRepository` as the smoke page does.

### 7. Theming

`packages/ui` exports `applyEventTheme(el, { primary, accent })`, which validates `#rrggbb`, derives the Ionic colour variables (`--ion-color-primary` plus rgb, shade and tint, and contrast), and sets them on the shell element, not on `:root` or `<html>`, so another event cannot inherit them. Invalid values are skipped. Contrast of the derived text colour is computed to meet WCAG 2.2 AA; if neither black nor white reaches 4.5:1 against the colour, the neutral colour is used.

### 8. Layout

- Attendee: `ion-app` with a header and an `ion-tab-bar` placeholder (one tab), tested at 360px.
- Manage: `ion-split-pane` with `ion-menu`, `when="(min-width: 1024px)"`, matching the project context.
- Both shells are components in `packages/ui` taking projected content and label-driven text through inputs; the apps own routing.

### 9. Labels

New registry file `packages/domain/src/labels/shell.ts` (`shell.*` keys: sign-in headings and fields, event list title and empty state, switcher, not-found, manage no-access, sign-out, MFA enrolment instructions) spread into `LABEL_DEFAULTS`. The existing spec-drift test is extended to cover `shell.*` keys named in this change's spec.

## Offline and sync

- Session: shell reads the stored session synchronously from `localStorage`, so the app opens offline while signed in.
- While `expired` and offline, `EventsRepository` is not called; the event list shows the label `shell.offline.title` instead of an error.
- No outbox operations, no Dexie. The event list and event are not cached across restarts yet; that arrives with the offline foundation change.
- No Realtime channels. No Storage buckets.

## Risks / Trade-offs

- [Event list is empty offline after a cold start] → Accepted; the offline foundation change caches events. The shell says so with `shell.offline.title`.
- [Same slug in two organisations] → Chooser page; the platform handover note suggests globally unique slugs.
- [Google redirect loses the deep link] → `returnTo` kept in `sessionStorage` and validated; covered by a unit test and an e2e step with a fake provider redirect.
- [Theme derivation produces low contrast] → Contrast check with neutral fallback; unit tested with pathological colours.
- [Guards mistaken for security] → Spec scenario and e2e that tampered clients are denied by the database; comments and docs say so.

## Open Questions

- Whether the manage menu items list is fixed in code or label-driven can wait: this change has one entry (Events); later changes add sections with their own labels.
