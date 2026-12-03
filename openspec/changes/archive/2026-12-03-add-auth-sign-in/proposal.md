# Proposal

## Why

The database foundation (`add-tenancy-and-identity-core`) assumes people can sign in, organisers hold an AAL2 session, and extra email addresses can be verified, but nothing provides those yet. Without them no user can reach any data, and email-only memberships can never link.

## What Changes

Delivers one capability: **people can sign in with Google or an emailed one-time code, organisers can step up to MFA, and users can prove ownership of additional emails.**

- Sign-in with Google, or a numeric email code (no magic links), via Supabase Auth with the built-in mailer. Code length, expiry and rate limits are configured.
- TOTP enrolment and challenge for organisers, so their sessions reach AAL2 (the database already enforces it).
- Proof of ownership for additional email addresses: a code is sent to the address, confirmed within limited attempts, then `verified_at` is set and email-only memberships link.
- New table `email_verification_challenges` (hashed codes, expiry, attempt counts), reachable only by Edge Functions.
- Two Edge Functions (request and confirm a code) with a small mail sender: Resend API when hosted, SMTP to Mailpit locally.
- `packages/auth`: framework-agnostic wrapper over supabase-js for sign-in, code entry, TOTP and assurance level, plus a UI-only role helper.
- Label keys with English defaults for auth messages, in `packages/domain`.

## Capabilities

### New Capabilities
- `identity/sign-in`: Google and email-code sign-in, first-sign-in account creation, code limits, session persistence and sign-out.
- `identity/multi-factor-auth`: organiser TOTP enrolment, AAL2 step-up, protected factor removal.
- `identity/email-verification`: request and confirm a code for an additional email, limits, and linking on success.

### Modified Capabilities
<!-- None: existing requirements (verified_at set only by the platform, link on verified email, AAL2 for organisers) are satisfied, not changed. -->

## Impact

- **Packages**: `packages/auth` (new code), `packages/domain` (label keys), `packages/db` (one table, migration).
- **Apps**: neither `apps/attendee` nor `apps/manage` exists yet; they will consume `packages/auth`. No UI here.
- **Supabase**: `config.jsonc` (Google, OTP, MFA, rate limits), `supabase/functions` (two functions), migration and pgTAP tests. New secrets: `RESEND_API_KEY`, `EMAIL_CODE_PEPPER`, Google client id and secret.
- **Private platform repo**: service-admin MFA enforcement and factor reset for organisers who lose their authenticator; hosted Auth dashboard settings (Google, SMTP, rate limits); consume `packages/auth`.

## Security and privacy

- Codes are 6 digits, stored only as keyed hashes, expire in 10 minutes, single use, with at most 5 attempts per challenge and request limits per account and address.
- The challenge table has no client access. Edge Functions take the user id from the verified JWT, never from the request.
- Responses do not reveal whether an address belongs to another account.
- A privileged database connection is used only inside the two functions.
- Organiser factor removal requires AAL2.

## Open decisions and assumptions

- **Google in an installed iOS PWA**: assumed the PKCE redirect flow works; to confirm on a device once an app exists.
- **Sign-up**: assumed open sign-up stays on, since access comes only from memberships.
- **Email templates**: out of MVP scope, so the sign-in email keeps Supabase's default wording with the code in it.
- **Passwords**: the apps do not offer them. Supabase cannot disable the method per project, so an API caller could create a password account, but only usable after proving the address, with AAL2 still required for organisers.

## Non-goals

- Angular sign-in screens and route guards (come with the apps).
- Apple, phone, SSO or password sign-in.
- Resend as Auth SMTP and email template design.
- Service-admin sign-in (platform repo).
- Invites, account deletion UI, and the offline data purge on sign-out (`packages/offline`).
