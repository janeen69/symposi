# Local development

Prerequisites: Docker, and Node 24.21.0 (`nvm use`, from `.nvmrc`). Then `npm ci`.

## First run

1. `npm run db:start` (Supabase stack; needs Docker) and `npm run db:reset` (migrations plus demo seed data).
2. `cp supabase/.env.example supabase/.env` and `cp supabase/functions/.env.example supabase/functions/.env` (gitignored placeholders), then in a second terminal `npx supabase functions serve`.
3. `npm run dev:attendee` (http://localhost:4200) and/or `npm run dev:manage` (http://localhost:4201).
4. Open `/dev/smoke` on either app. Sign in with any address; the emailed code is in Mailpit at http://127.0.0.1:54324. Dev builds only.

Demo event: `spring-summit` (id `00000000-0000-0000-0000-00000000d001`). The seed has unlinked memberships for `demo-attendee@example.test` (attendee) and `demo-organiser@example.test` (organiser; needs TOTP enrolment for AAL2 before it sees content).

## What the scripts do

- `npm run env:local` writes `apps/*/src/environments/environment.local.ts` (gitignored) from `supabase status`; development builds swap it in. `node scripts/write-env.mjs --placeholder` writes empty values when no stack is running. Production builds use the committed empty `environment.ts`.
- `npm run test:e2e` starts the dev servers (or reuses running ones) and a production build of the attendee app on port 4300 for the offline test.
- `npm run check:bundles` scans built bundles for server-only code and privileged keys.

## Gotchas

- Auth redirect URLs for the app ports are set in `supabase/config.jsonc`; restart the stack after changing them.
- The apps compile `packages/*` source with Angular's compiler, so Angular tsconfigs relax `noPropertyAccessFromIndexSignature` to match the Node-side packages.
- E2E uses the installed Google Chrome (`channel: 'chrome'`); no browser download.
