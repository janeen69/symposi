# Local development

Prerequisites: Docker, and Node 24.21.0 (`nvm use`, from `.nvmrc`). Then `npm ci`.

## First run

1. `npm run db:start` (Supabase stack; needs Docker) and `npm run db:reset` (migrations plus demo seed data).
2. `cp supabase/.env.example supabase/.env` and `cp supabase/functions/.env.example supabase/functions/.env` (gitignored placeholders), then in a second terminal `npx supabase functions serve`.
3. `npm run dev:attendee` (http://localhost:4200) and/or `npm run dev:manage` (http://localhost:4201).
4. Open an app and sign in with any address; the emailed code (eight digits) is in Mailpit at http://127.0.0.1:54324.
   - Attendee: http://localhost:4200/ goes to sign-in, then to your event at `/e/spring-summit` (or to a list when you belong to several).
   - Manage: http://localhost:4201/ goes to sign-in, then (for an organiser) to authenticator enrolment the first time and the challenge after that, then to your events.
   - Google sign-in needs real credentials in `supabase/.env` (see `packages/auth/CLAUDE.md`); the code sign-in works without them.
   - Dev builds also serve the run-up screens at `/dev/smoke` on either app.

Demo event: `spring-summit` (id `00000000-0000-0000-0000-00000000d001`). The seed has unlinked memberships for `demo-attendee@example.test` (attendee) and `demo-organiser@example.test` (organiser; needs TOTP enrolment for AAL2 before it sees content).

## What the scripts do

- `npm run env:local` writes `apps/*/src/environments/environment.local.ts` (gitignored) from `supabase status`; development builds swap it in. `node scripts/write-env.mjs --placeholder` writes empty values when no stack is running. Production builds use the committed empty `environment.ts`.
- `npm run test:e2e` starts the dev servers (or reuses running ones) and a production build of the attendee app on port 4300 for the offline tests. That build uses the `e2e` configuration (production plus `environment.local.ts`, written to `dist/apps/attendee-e2e`), because the committed `environment.ts` is empty and the app cannot sign in without it.
- `npm run check:bundles` scans built bundles for server-only code and privileged keys.

## Gotchas

- Auth redirect URLs for the app ports are set in `supabase/config.jsonc`; restart the stack after changing them.
- The apps compile `packages/*` source with Angular's compiler, so Angular tsconfigs relax `noPropertyAccessFromIndexSignature` to match the Node-side packages.
- A fresh address can request a sign-in code once a minute; a test that signs the same address in twice ages the earlier code first (`ageSignInCodeFor` in `e2e/support.ts`).
- E2E uses the installed Google Chrome (`channel: 'chrome'`); no browser download.
