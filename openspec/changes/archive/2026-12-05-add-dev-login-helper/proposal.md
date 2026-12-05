# Proposal

## Why

Signing in locally takes three manual steps: type a seeded email, open Mailpit for the 8-digit code, and (for manage) enrol an authenticator app whose secret changes on every `npm run db:reset`. This slows every manual check of the apps.

## What Changes

- **Seed (D):** `supabase/seed.sql` creates the two demo accounts (`demo-attendee@example.test`, `demo-organiser@example.test`) in Auth with confirmed emails, and gives the organiser a verified TOTP factor with a fixed, documented, dev-only secret. The existing unlinked demo memberships link through the existing verified-email trigger.
- **Script (B):** `npm run dev:login <persona|email>` requests the real sign-in code through Auth, reads it from the local Mailpit API, verifies it, and for the organiser answers the TOTP challenge with the known secret (AAL2). It prints the session and a one-line snippet that stores it in the browser (`localStorage`), so the apps start signed in.
- Docs: `docs/local-development.md` explains the personas, the dev secret and how to add the factor to a real authenticator app.

No app, package, RLS or AAL2 policy changes. The apps and Auth are exercised exactly as in normal sign-in.

## Capabilities

### New Capabilities
- `dev-tooling/local-dev-login`: seeded demo accounts with a fixed TOTP factor, and a local-only command that signs in as a demo persona (AAL1 or AAL2).

### Modified Capabilities
<!-- None: no existing requirement changes. -->

## Impact

- `supabase/seed.sql` (auth rows; local only, never run on hosted).
- New `scripts/dev-login.mjs`, `package.json` script, `docs/local-development.md`.
- A pgTAP or integration check that the seed rows behave (see design).

## Non-goals

- Skipping or loosening MFA, RLS or AAL2 (rejected: option E).
- A sign-in panel in the apps, or any dev branch in app code (possible later change).
- A dev Edge Function that mints sessions.
- Static email codes: Auth does not support them.

## Open decisions and assumptions

- None of the listed open decisions are touched.
- Assumption: the seed row format for `auth.users`, `auth.identities` and `auth.mfa_factors` must be verified against the local Auth version before relying on it (first apply task).

## Security and privacy

- The TOTP secret is public (this repo is public) and valid only in databases that ran `seed.sql`, which hosted environments never do. The script refuses any non-localhost `SUPABASE_URL`, and reads Mailpit only on localhost.
- The script uses the anon key and the real Auth flow only; no `service_role` key anywhere. Demo emails use the reserved `.test` domain.

## Private platform repo

- Nothing required. If it seeds its own demo data it must not reuse these ids or the dev secret.
