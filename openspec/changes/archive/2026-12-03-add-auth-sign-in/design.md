# Design

## Context

Supabase Auth already provides sessions, email OTP, Google OAuth and TOTP MFA; this change configures and wraps them and adds the one thing Auth lacks: proof of ownership of a *secondary* address. The database already has what consumes the results: `user_emails` (clients cannot set `verified_at`), a trigger that links email-only memberships when `verified_at` is set, `auth.users` triggers that create the profile and primary email row, and AAL2 checks in `private.is_organiser`. `supabase/config.jsonc` currently has `email.otp_expiry` 3600, `enable_confirmations` false, TOTP disabled, no Google provider, and `email_sent` limited to 2 per hour. No apps exist, so there is no UI; `packages/auth` is framework-agnostic TypeScript. See proposal.md for scope.

## Goals / Non-Goals

**Goals:**
- Sign-in, MFA and email proof working end to end against the local stack, tested without a UI.
- Everything the apps need behind one small `packages/auth` API.

**Non-Goals:**
- Angular wiring, route guards, screens, offline data purge on sign-out.
- Changing existing RLS or membership behaviour.

## Decisions

### 1. Sign-in uses Supabase Auth as is
Config changes in `supabase/config.jsonc`:

| Setting | Value | Why |
|---|---|---|
| `external.google` | enabled; client id and secret from env | Google sign-in |
| `email.otp_length` | 8 | Auth limits wrong codes per IP, not per code, so a longer code offsets distributed guessing |
| `email.otp_expiry` | 600 | 10-minute codes |
| `email.max_frequency` | `60s` | one code per address per minute |
| `email.enable_confirmations` | true | otherwise a new user is confirmed when a code is requested, before the address is proven, so the primary email would be marked verified and memberships linked on an unread email |
| `rate_limit.email_sent` | raised for local dev only | the default of 2 per hour breaks tests |
| `mfa.totp.enroll_enabled`, `verify_enabled` | true | organiser MFA |
| `mfa.max_enrolled_factors` | 3 | no reason for 10 |

The email template shows the code via `{{ .Token }}` and never `{{ .ConfirmationURL }}`; the default wording is kept (templates are out of MVP scope). Open sign-up stays on because access comes only from memberships. Automatic identity linking by verified email makes Google and email-code sign-in reach the same account.

Alternatives rejected: magic links (open in Safari, not the installed iOS PWA); a custom OTP system for sign-in (reinvents what Auth does and loses its rate limits).

### 2. Secondary-email proof is custom
Auth's built-in mailer only sends Auth's own emails, so this flow uses two Edge Functions and Resend. Sign-in itself still uses the built-in mailer.

**New table** `public.email_verification_challenges` (global, user-scoped; no organisation or event, since the data belongs to a person, not a tenant):

| Column | Notes |
|---|---|
| `id` uuid pk | |
| `user_id` uuid not null | fk `auth.users` on delete cascade |
| `email` text not null | lower case, matches a `user_emails` row of that user |
| `code_hash` text not null | HMAC-SHA256 of `id:code` with `EMAIL_CODE_PEPPER` |
| `attempts` int not null default 0 | check `0 <= attempts <= 5` |
| `expires_at` timestamptz not null | created + 10 minutes |
| `consumed_at`, `voided_at` timestamptz null | single use; superseded or edited |
| `created_at` timestamptz default now() | |

Indexes: `(user_id, created_at)` for the hourly limit, `(user_id, email, created_at)` for the per-address limit and the open-challenge lookup.

**RLS**: enabled with one explicit policy, `for all to authenticated using (false) with check (false)`, so clients read zero rows and cannot write; `anon` has no policy. Only the Edge Functions, over a privileged connection, touch the table.

A trigger on `user_emails` (after update of `email`) voids open challenges for the old address.

**Request function** (`request-email-verification`, JWT required):
1. Verify the JWT and take `user.id` from it. The body carries only `email`.
2. Read the user's `user_emails` row through a user-scoped client (RLS), so another user's address looks the same as an unknown one. If verified, return `already_verified`.
3. Enforce limits from the table: at most 5 challenges per user in the last hour, at most 1 per address in the last 60 seconds; otherwise 429 with `auth.error.too_many_requests`.
4. In one transaction void open challenges for that address, generate a 6-digit code with `crypto.getRandomValues`, insert the hash.
5. Send the email; if sending fails, void the challenge and return 502.
6. Respond `{status: "sent"}`, also for foreign or unknown addresses (nothing sent), so the response is no oracle.

**Confirm function** (`confirm-email-verification`, JWT required, body `{email, code}`):
1. Same authentication and ownership read.
2. Find the newest open challenge (not consumed, voided or expired). Atomically `update ... set attempts = attempts + 1 where id = $1 and attempts < 5 returning *`; no row means locked.
3. Compare hashes in constant time. A mismatch returns `auth.error.code_invalid`.
4. On a match, in one transaction set `consumed_at` and `user_emails.verified_at = now()`; the existing trigger links email-only memberships.

**Mail sender** (`supabase/functions/_shared/mailer.ts`): Resend HTTP API when `RESEND_API_KEY` is set, otherwise a minimal built-in SMTP client to the local Mailpit (nodemailer does not work in the Edge runtime: its DNS lookups are unsupported). One interface, so a later change can swap providers.

### 3. Data paths
| Path | Used for |
|---|---|
| supabase-js (RLS) | Clients add, edit and read their own `user_emails`; sign-in, OTP and MFA calls to Auth |
| Edge Function with `postgres.js` and plain SQL over `SUPABASE_DB_URL` | Challenge table reads and writes and setting `verified_at`. Plain SQL rather than Drizzle because a function bundle cannot import `packages/db` (outside `supabase/functions`) |

This is the only place `service_role` / a privileged connection is used. Each function re-checks the caller by validating the JWT and reading the user's own row with the user's token before using the privileged connection.

### 4. MFA
No custom code: Auth enforces enrolment, challenge and the AAL2 claim; the database policies already read `aal`. `packages/auth` exposes `enrolTotp`, `verifyTotp`, `challengeAndVerify`, `getAssuranceLevel` and `listFactors`. Removing a verified factor needs AAL2 in Auth. Organisers who lose their authenticator are reset by a platform admin (platform repo).

### 5. `packages/auth`
A thin class over supabase-js with an injected client (testable, no Angular): `requestEmailCode`, `verifyEmailCode`, `signInWithGoogle`, MFA methods above, `requestSecondaryEmailCode`, `confirmSecondaryEmail`, `signOut`, `onAuthStateChange`, and `roleHints(memberships)` for display only, documented as not authorisation. Errors map to label keys defined in `packages/domain` (`AUTH_LABEL_KEYS` with English defaults) for Transloco to pick up later.

### 6. Offline
The stored session lets the app start offline; `supabase-js` defers refresh until online and the client makes no data requests while the token is expired and the network is down. No outbox operations are added: sign-in, MFA and email verification need the network and are never queued. Sign-out purging local data belongs to `packages/offline`.

### 7. Realtime and Storage
None used. No Storage buckets.

### 8. Testing
- pgTAP: challenge table is invisible and unwritable to every role, the edited-address trigger voids challenges, the attempts check holds.
- Integration (`npm run test:integration`, against the local stack, reading codes from Mailpit's API): email-code sign-in, same account via second method where testable, wrong, expired and reused codes, TOTP enrolment and AAL2, factor removal at AAL1 denied, the full secondary-email flow including limits and lockout, and a tampered-client check against RLS.
- Unit: `packages/auth` with a fake client, covering error-to-label mapping.

## Risks / Trade-offs

- [Supabase cannot disable password sign-up per project, so an API caller can create a password account] → it stays unusable until the emailed code proves the address, the primary email stays unverified until then, and organiser access still needs AAL2, so there is no escalation; the apps simply never offer it.
- [Auth reports wrong and expired sign-in codes identically (`otp_expired`), so the client cannot tell them apart] → one label key (`auth.error.code_invalid`, "invalid or expired") for sign-in; the secondary-email flow is our own code and keeps separate keys.
- [TOTP codes have 6 digits and, locally, wrong codes are never throttled: 40 in a row all returned `mfa_verification_failed`. Auth's limits are per IP and need a rate-limit header only the hosted platform sets] → verify throttling on hosted staging before relying on it; a per-user lockout needs an Auth MFA verification-attempt hook (function plus attempt table) and is deferred as its own change if staging shows the per-IP limit is not enough.
- [Distributed guessing of sign-in codes, since Auth limits per IP] → 8-digit codes and 10-minute expiry; revisit if abuse appears.
- [Auth's `email_sent` limit is project-wide, so an attacker can exhaust it for everyone] → raise it for production via the platform dashboard, add CAPTCHA later (not in this change), note in the platform handover.
- [Adding an address already on another account fails on a uniqueness error, revealing it is registered] → accepted for now, since the failure is already specified; the request limits reduce enumeration speed.
- [Pepper or Resend key leak] → secrets only in function env, never in the repo; rotating the pepper only voids open challenges.
- [Google redirect in an installed iOS PWA may not return to the app] → verify on a device once an app exists; fallback is a popup flow.
- [Two mailers (built-in for sign-in, Resend for proof)] → one `Mailer` interface now; moving Auth to Resend SMTP later removes the split.

## Migration Plan

One new table, a trigger, config changes and two functions. Local: `supabase db reset`, `supabase functions serve`. Hosted: apply the migration, set function secrets (`RESEND_API_KEY`, `EMAIL_CODE_PEPPER`), then set the Google provider, OTP, MFA and rate-limit settings in the Auth dashboard (the platform repo's job; config.jsonc only affects local). Rollback is dropping the functions and table; no user data is migrated.

## Open Questions

- Whether `rate_limit.sign_in_sign_ups` and `token_verifications` need tuning for events where many attendees share one venue IP. Can be adjusted later without changing specs.
