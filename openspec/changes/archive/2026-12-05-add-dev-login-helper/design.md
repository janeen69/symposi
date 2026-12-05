# Design

## Context

Seed memberships are email-only and unlinked (`supabase/seed.sql`, end of file); they link when a `user_emails` row is verified (`link_memberships_for_verified_email`). An `auth.users` insert creates `profiles`, `profile_private` and the primary `user_emails` row, verified when the provider confirmed the email. So seeding confirmed `auth.users` rows should link the memberships through existing triggers, with no new schema. Enrolment normally generates the TOTP secret server-side, so a fixed secret can only come from seeding `auth.mfa_factors` directly. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** one command per persona; MFA that survives `db:reset`; real Auth throughout; local only.
**Non-Goals:** app UI, policy changes, Edge Functions, hosted use.

## Decisions

1. **Seed auth rows in `seed.sql`, not a migration.** The seed runs only on local reset, so hosted databases never receive the accounts or the secret. Rows: `auth.users` (fixed ids, confirmed email, no usable password), `auth.identities` (email provider), `auth.mfa_factors` (type `totp`, status `verified`, fixed secret). Alternative, a migration, rejected: it would reach hosted.
2. **Script, not app code (B).** `scripts/dev-login.mjs` uses `@supabase/supabase-js` with the anon key from `supabase status` (same source as `scripts/write-env.mjs`): `signInWithOtp` → poll Mailpit `GET /api/v1/messages` and read the newest message to the address → `verifyOtp` → for the organiser `mfa.listFactors`, `challenge`, `verify` with a TOTP computed from the dev secret. It prints the session JSON and a console snippet writing it to the apps' `localStorage` key. The TOTP computation reuses the helper the e2e tests use if it can be shared without importing across apps; otherwise a small RFC 6238 function in the script.
3. **Loopback guard.** Parse `SUPABASE_URL` and the Mailpit URL; exit unless the host is `localhost`, `127.0.0.1` or `::1`.
4. **Data path:** supabase-js with RLS and the anon key only. No Drizzle, no `service_role`. `check:service-role` must still pass.
5. **Secret location.** One constant in a dev-only module (`scripts/dev-secrets.mjs`) mirrored in the seed and documented; labelled public and dev-only.

## Risks / Trade-offs

- **Seed format drift:** GoTrue may encrypt or encode `auth.mfa_factors.secret` or require extra columns in other versions. First task verifies it against the pinned local Auth version; a test fails on drift.
- **Rate limits:** the sign-in code request is limited per address; repeated runs may hit the email limit. The script reports the limit; the local limits are already generous.
- **Seed-only users could mask a real sign-in bug** (linking on first sign-in is no longer exercised for the demo users). Mitigation: existing integration tests keep using fresh emails.
- **Public secret:** acceptable because it only exists in local databases; documented as such.

## Offline / Realtime / Storage

Not applicable: no attendee data path, channel or bucket changes.

## Findings (verified during apply, local Auth with Supabase CLI stack)

- `auth.mfa_factors.secret` is the plain base32 text; a seeded `verified` `totp` row is accepted by `mfa.listFactors`, `challenge` and `verify`, and the resulting token carries `aal2`.
- Seeding `auth.users` needs the token columns set to `''` (not null) and an `auth.identities` row (`provider_id` = user id, provider `email`). Inserting a confirmed user fires the existing trigger, so profile, verified `user_emails` and linked memberships appear with no new schema.
- The apps use supabase-js's default storage key (`sb-<first host label>-auth-token`, i.e. `sb-127-auth-token` for 127.0.0.1) in `localStorage`; the script derives it from the API URL.
- The integration harness tracks and deletes every user it signs in, so tests must not sign in the demo accounts through `signInWithCode`/`signInAgain`.
- Node before 22 needs the `ws` transport for supabase-js, as in the harness.
