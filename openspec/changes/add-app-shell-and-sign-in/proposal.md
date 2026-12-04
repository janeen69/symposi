# Proposal

## Why

The backend can sign people in, challenge organisers for MFA and hide events behind RLS, but both apps are placeholders. The only way to sign in today is the dev-only `/dev/smoke` screen. Until a real person can sign in and reach their event, nothing else (event home, schedule, organiser editing) can be built or demonstrated. The event URL scheme is also an open decision that every later screen depends on.

## What Changes

One capability: **a signed-in person reaches the right event in each app**.

- Sign-in screens in both apps: email one-time code and Google, using `AuthClient` from `packages/auth`. No magic links, no passwords.
- Session start-up that works offline (`getStoredSession()`), sign-out, and route guards for "needs a session".
- Event routing under **`/e/{slug}`** in the attendee app. Open decision resolved: path-based, one origin per app.
- Attendee event switcher: a signed-in person with several current events lists them and moves between them. Event data is never mixed.
- Manage app: event picker for organisers of several events, then `/e/{slug}` routes for the chosen event.
- Organiser MFA gate in manage: enrol a TOTP factor or enter a challenge code before any organiser screen, driven by `mfaStep`.
- Layout shells: attendee mobile-first (360px+) with a tab bar placeholder; manage responsive with `ion-split-pane` and a side menu from 1024px.
- Theming from the event's primary and accent colours, and showing the event name, applied once the event loads.
- New `packages/ui` holding the shared shell components and theme helper.
- New `EventsRepository` in `packages/data-access` listing the caller's events (RLS-filtered) and loading one by slug, injected via `packages/angular-core`.
- New label keys with English defaults for all shell text.
- The dev smoke screens remain, dev-only.

## Capabilities

### New Capabilities
- `app-shell/event-entry`: how a person signs in, is routed to an event by slug, switches events, passes the organiser MFA gate and sees event branding.

### Modified Capabilities
<!-- None. Existing identity, access and tenancy requirements are unchanged; this change consumes them. -->

## Impact

- **Apps:** `apps/attendee`, `apps/manage` (routes, guards, shells, sign-in and MFA pages).
- **Packages:** new `packages/ui`; `packages/data-access` (events repository); `packages/angular-core` (tokens, auth state service, guards); `packages/domain` (shell label keys); `packages/labels` (consumed only).
- **Database:** no schema or policy changes. Events are read through the existing participant and organiser select policies.
- **Tests:** unit tests for guards and state, Playwright flows in `e2e`.

## Non-goals

- Event home content, FAQ, info pages and venues screens (next change).
- Offline data layer, Dexie and the outbox. Only the auth session works offline here.
- Profile editing, additional email linking and sponsor screens.
- Organiser editing screens and membership management.
- Subdomain-per-event routing (abstract the event resolver, but only path routing is built).
- Event logo and banner images: no Storage bucket exists yet, so they need their own change (bucket, policies, image transformations).
- Push notifications, install prompts and service-worker scope changes.

## Open decisions and assumptions

- **Event URLs (open decision): resolved as `/e/{slug}`.** Archive should record this so `config.yaml` can be updated.
- **Assumption:** `events.slug` is unique only per organisation, so two organisations may share a slug. The slug route resolves among events the caller can already see. If a person can see two events with the same slug, the shell asks them to choose. Globally unique slugs would be a platform-side decision.
- **Assumption:** before sign-in there is no readable event data under RLS, so the sign-in screen uses the neutral Symposi theme and registry-default labels. Event branding and per-event label overrides apply after sign-in.
- **Assumption:** the Google redirect returns to the app origin, then the app forwards to the stored deep link.

## Security and privacy

- Guards and role helpers are display conveniences only. RLS and AAL2 checks decide every request; the shell never relies on hidden UI.
- No `service_role` key, privileged connection or `@supabase/*` import in either app. All data access goes through repositories.
- The post-sign-in redirect accepts same-origin relative paths only, to prevent open redirects.
- Offline with an expired token: the shell shows signed-in state from the stored session and makes no data request until the token refreshes.
- Nothing personal is stored beyond the existing Supabase session in `localStorage`. Sign-out clears it.
- Organiser screens stay unreachable until the session is AAL2, with the database denying data regardless.

## Private platform repo

- Event URL decision: platform provisioning should give each event a slug that is stable once published, and may prefer globally unique slugs.
- Hosted Auth redirect allow-lists must include each app's `/e/*` return URL and the Google OAuth callback (see `docs/platform-repo-handover.md`).
- The platform should send organisers to the manage app's `/e/{slug}` URL in invitations.
