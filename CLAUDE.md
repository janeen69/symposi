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

<!-- Confirm these once setup-monorepo is done -->
- Start local backend: `npx supabase start`
- Serve an app: `npx nx serve attendee` / `npx nx serve manage`
- Generate a migration after schema edits: `npx drizzle-kit generate` (then review the SQL)
- Apply migrations locally: `npx supabase db reset`
- Regenerate DB types: `npm run db:types`
- Tests: `npx nx affected -t lint test` · RLS: `npx supabase test db` · e2e: `npx nx e2e attendee-e2e`
- Before saying a task is done: lint, unit tests and `supabase test db` must pass.

## Never

- Never use the `service_role` key or a privileged DB connection outside `supabase/functions/`.
- Never disable, loosen or skip an RLS policy or test to make something pass.
- Never edit a migration that has already been committed. Write a new one.
- Never import one app from another; shared code goes in `packages/`.
- Never call Supabase from components directly; use `packages/data-access`.
- Never hard-code attendee-facing text; add a label key with an English default.
- Never store images in Postgres; use Supabase Storage.
- Never commit secrets or `.env*` files. This repo is public.

## Where things live

- `packages/db`: Drizzle schema, RLS policies, migrations (see its CLAUDE.md)
- `supabase/functions`: Edge Functions (Deno); the only place privileged access is allowed
- `supabase/tests`: pgTAP isolation tests; every table needs them
- `packages/offline`: Dexie, sync and outbox (attendee app only)