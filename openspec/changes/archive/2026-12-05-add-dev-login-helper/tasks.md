# Tasks

## 1. Verify seed format

- [x] 1.1 With the stack running, enrol a TOTP factor and sign in once through the apps; inspect `auth.users`, `auth.identities` and `auth.mfa_factors` rows (column set, secret encoding) for the pinned Auth version, and record the findings in design.md
- [x] 1.2 Check the Auth client's `localStorage` key and session shape for the apps

## 2. Database (seed)

- [x] 2.1 Add the demo attendee and organiser to `supabase/seed.sql` as confirmed Auth users with identities and no usable password, with fixed ids
- [x] 2.2 Add the verified TOTP factor for the organiser with the fixed dev secret, commented as public and development-only
- [x] 2.3 Confirm the demo memberships link after `npm run db:reset` and the profile and `user_emails` rows exist

## 3. Tests (pgTAP / integration)

- [x] 3.1 Add a pgTAP check that after the seed the demo memberships are linked, the organiser has exactly one verified TOTP factor, and the attendee has none
- [x] 3.2 Add an integration test: the script's flow gives AAL1 for the attendee and AAL2 for the organiser, and an AAL1 organiser session is still denied
- [x] 3.3 Add a unit test for the loopback guard (accepts localhost, 127.0.0.1, ::1; rejects others)

## 4. Script

- [x] 4.1 Add `scripts/dev-login.mjs` and the `dev:login` npm script: personas `attendee` and `organiser` or a demo email; anon key from `supabase status`; Mailpit poll with timeout; clear errors when Auth or Mailpit is down
- [x] 4.2 Add the TOTP step for personas with a factor, using the shared dev secret
- [x] 4.3 Output the session JSON and a browser snippet that writes it to `localStorage`
- [x] 4.4 Refuse non-loopback Supabase and Mailpit addresses before any request

## 5. Docs

- [x] 5.1 Update `docs/local-development.md`: personas, the command, the dev secret and adding it to an authenticator app; note it is for local only

## 6. Final checks

- [x] 6.1 Run `npm run db:reset`, `db:test`, `test:unit`, `typecheck`, `check:service-role`, `test:integration`, and `nx run-many -t build lint test`; run `check:bundles` after a build
- [x] 6.2 Confirm no app or package source changed and no `.env*` or real secret was committed
