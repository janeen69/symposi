# Tasks

Prerequisites already in place: local Supabase stack (Docker), the database foundation, `npm run db:*` scripts. No Angular apps exist, so there are no UI tasks and no Playwright flows; the flows are covered by integration tests against the local stack (group 4).

## 1. Auth configuration and database

- [x] 1.1 Update `supabase/config.jsonc`: enable Google (client id and secret from env), `otp_length` 8, `otp_expiry` 600, `max_frequency` 60s, TOTP enrol and verify enabled, `max_enrolled_factors` 3, local-only `email_sent` raised (the explicit `verify_jwt` entries for the two functions are added with the functions in 2.2 and 2.3, since the CLI refuses to start when a configured function folder is missing); verify `npx supabase stop && npx supabase start` loads it and `GET /auth/v1/settings` reports Google enabled
- [x] 1.2 Add an email template that shows the code through `{{ .Token }}` and no link, wired through config; verify by requesting a code and reading the message from Mailpit (`http://127.0.0.1:54324`): it contains the code and no URL
- [x] 1.3 Define `email_verification_challenges` in the Drizzle schema (columns, attempts check, indexes, deny-all policy) and generate the migration; review the SQL and confirm `npm run db:generate` then reports no drift
- [x] 1.4 Add a custom migration with a trigger on `user_emails` that voids open challenges when an address is edited; verify by applying it with `npm run db:reset`
- [x] 1.5 Write pgTAP tests in `supabase/tests/database/008-email-verification-challenges.sql` covering every scenario under "Challenge data is not accessible to clients" (own user, other user, other organisation, anonymous, forge insert and update), the attempts check, and the voiding trigger; verify `npm run db:test` passes, including the RLS coverage test

## 2. Edge Functions

- [x] 2.1 Add `supabase/functions/_shared/` with pure helpers (6-digit code generation, HMAC hash, constant-time compare, limit decisions) kept free of Deno globals, and the `Mailer` interface with Resend and SMTP implementations; verify `npm run test:unit` covers code format, hash determinism, wrong-pepper mismatch and each limit boundary
- [x] 2.2 Implement `request-email-verification` (JWT user, ownership read through the user's token, limits, void-and-insert transaction, send, void on send failure, identical response for foreign and unknown addresses); verify with `curl` against `npx supabase functions serve` that a request for an own pending address delivers a message to Mailpit and a foreign address does not
- [x] 2.3 Implement `confirm-email-verification` (atomic attempt count, constant-time compare, consume and set `verified_at` in one transaction); verify with `curl` that the correct code verifies the address and links an email-only membership
- [x] 2.4 Add `supabase/functions/.env.example` without secrets and document `RESEND_API_KEY`, `EMAIL_CODE_PEPPER`, Google secrets; verify `git check-ignore supabase/functions/.env` succeeds and `npm run check:service-role` still passes (the functions folder is exempt)

## 3. packages/auth and label keys

- [x] 3.1 Create `packages/auth` with an injected-client `AuthClient` (email code, Google, TOTP enrol/verify/challenge, assurance level, secondary-email request and confirm, sign-out, state listener) and add `@supabase/supabase-js`; verify unit tests with a fake client cover each method's success and error path
- [x] 3.2 Add `AUTH_LABEL_KEYS` with English defaults to `packages/domain` and map every auth error to a key in `packages/auth`; verify a unit test fails if an error code has no label key
- [x] 3.3 Add the display-only `roleHints(memberships)` helper with a doc comment stating it is not authorisation; verify its unit tests and that no `packages/auth` code path makes access decisions
- [x] 3.4 Run `npm run typecheck`; verify it passes with the new package included

## 4. Integration tests (local stack)

- [x] 4.1 Add a harness under `tests/integration` (Mailpit API reader, per-test user creation, Auth admin client for setup only, `npm run test:integration`); verify a smoke test signs up a user and reads its code from Mailpit
- [x] 4.2 Test every scenario in `specs/identity/sign-in/spec.md` (two cannot be fully automated locally and are covered as stated: the Google handshake by a redirect test, and the per-IP verification-attempt limit by an explicit skipped test, because the local Auth server does not enforce per-IP limits): code sign-in, no link in the email, password rejected, first-sign-in profile and verified email, memberships linked at first sign-in, wrong, expired (age the token in `auth.one_time_tokens`), reused and cross-address codes, verification and request limits, session restart, sign-out revocation; verify the suite passes
- [x] 4.3 Test every scenario in `specs/identity/multi-factor-auth/spec.md` (the TOTP attempt limit cannot be exercised locally because the local Auth server does not enforce per-IP limits; it is an explicit skipped test and a hosted-staging check): enrol and confirm, unconfirmed factor stays AAL1, AAL2 after challenge, organiser denied at AAL1, no-factor organiser denied but can enrol, attendee unaffected, TOTP attempt limit, factor removal at AAL1 denied and at AAL2 allowed, another user's factor untouched; verify the suite passes
- [x] 4.4 Test every scenario in `specs/identity/email-verification/spec.md`: request own, foreign and verified addresses, unauthenticated request, expiry, single use, superseded code, hash-only storage, correct and wrong code, another user's confirmation, edited address, lockout after five wrong codes, sixth request, request within 60 seconds, linking on success; verify the suite passes
- [x] 4.5 Test the tampered-client and cross-organisation scenarios against RLS with real sessions; verify the denied cases return no rows

## 5. Documentation and handover

- [x] 5.1 Document the auth setup, secrets, local flow and `packages/auth` usage in `packages/auth/CLAUDE.md`, and add the new commands to the root `CLAUDE.md`; verify each documented command runs as written
- [x] 5.2 Extend `docs/platform-repo-handover.md` with: service-admin MFA, resetting a lost authenticator, hosted Auth dashboard settings (Google, OTP, MFA, rate limits, SMTP), function secrets, and the project-wide email send limit; verify it covers each item named in the proposal's Impact section

## 6. Integration checks

- [x] 6.1 Run `npm run db:reset`, `npm run db:test`, `npm run test:unit`, `npm run test:integration`, `npm run typecheck`, `npm run check:service-role`; regenerate DB types and confirm the only diff is the new table; verify all pass
- [x] 6.2 Run `openspec validate add-auth-sign-in --strict`; verify it passes

## Workflow follow-up

- Archive the change after review and verify the resulting main specs.
- Before archiving, record the outcome of the Google-in-installed-iOS-PWA check if an app exists by then.
