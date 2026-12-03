# Symposi

Open-source core of Symposi: a multi-tenant companion app for events.
`apps/attendee` (offline-first Ionic PWA) and `apps/manage` (organiser app), on Supabase.
The service-admin app lives in a separate private repo.

## How we work: OpenSpec

- Any new feature or behaviour change goes through OpenSpec: `/opsx:propose` → human review → `/opsx:apply` → `/opsx:archive`.
- Bug fixes, refactors, styling and dependency bumps can be done directly, without a change.
- Before planning anything, read `openspec/config.yaml` (project context and rules) and the relevant `openspec/specs/<capability>/spec.md`.
- While applying a change, work only on that change's `tasks.md`. Tick tasks off as you go. If something isn't covered, stop and ask rather than expanding scope.
- If code and specs disagree, say so. Don't silently "fix" either one.

## Commands

Confirmed working (database layer):
- Start local backend: `npx supabase start` (needs Docker)
- Generate a migration after schema edits: `npm run db:generate` (then review the SQL). Migrations are written to `supabase/migrations`, not `packages/db`, because that is where `supabase db reset` reads them. Hand-written SQL (functions, triggers): `npx drizzle-kit generate --custom --name=<name> --config packages/db/drizzle.config.ts`
- Apply migrations and seed locally: `npm run db:reset`
- Regenerate DB types: `npm run db:types`
- RLS / isolation tests: `npm run db:test` (pgTAP, runs against the local stack)
- Unit tests: `npm run test:unit` · typecheck: `npm run typecheck` · service_role check: `npm run check:service-role`
- Edge Functions (auth email proof): `npx supabase functions serve` in a second terminal (copy the `.env.example` files first, see `packages/auth/CLAUDE.md`)
- Integration tests (real stack, Mailpit and functions running): `npm run test:integration`

Not set up yet (no Nx workspace or apps exist): `npx nx serve attendee|manage`, `npx nx affected -t lint test`, `npx nx e2e attendee-e2e`.
- Before saying a task is done: unit tests, typecheck, `check:service-role` and `db:test` must pass, plus `test:integration` when auth or the Edge Functions changed (plus lint once Nx exists).

## Never

- Never use the `service_role` key or a privileged DB connection outside `supabase/functions/`.
- Never disable, loosen or skip an RLS policy or test to make something pass.
- Never edit a migration that has already been committed. Write a new one.
- Never import one app from another; shared code goes in `packages/`.
- Never call Supabase from components directly; use `packages/data-access`.
- Never hard-code attendee-facing text; register a label key with an English default in `packages/domain` (how: `packages/labels/CLAUDE.md`).
- Never render organiser-written text with `[innerHTML]`, `bypassSecurityTrust*` or any markup string. Parse Markdown with `packages/content` and render the tree with templates (rules: `packages/content/CLAUDE.md`).
- Never store images in Postgres; use Supabase Storage.
- Never commit secrets or `.env*` files. This repo is public.

## Where things live

- `packages/db`: Drizzle schema, RLS policies, migrations (see its CLAUDE.md)
- `supabase/functions`: Edge Functions (Deno); the only place privileged access is allowed
- `supabase/tests`: pgTAP isolation tests; every table needs them
- `packages/domain`: shared constants and types, the label registry and override validation (no dependencies, safe for browsers)
- `packages/content`: safe rendering of organiser Markdown (a typed tree, never HTML), FAQ ordering helpers
- `packages/labels`: resolves attendee-facing text for one event (registry defaults plus per-event overrides) and the Transloco-compatible loader
- `packages/data-access`: typed supabase-js repositories, the ONLY way apps touch data (see `LabelsRepository`)
- `packages/auth`: sign-in, MFA and secondary-email verification client
- `packages/offline`: Dexie, sync and outbox (attendee app only)