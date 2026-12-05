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

Apps (Nx; needs the local stack running, see `docs/local-development.md`):
- Run an app against the local stack: `npm run dev:attendee` (port 4200) or `npm run dev:manage` (port 4201). They write the gitignored `environment.local.ts` from `supabase status` first (`npm run env:local` does only that). Dev-only run-up screens live at `/dev/smoke`.
- Build / lint / test everything: `npx nx run-many -t build lint test typecheck` · affected only: `npx nx affected -t lint test`
- End-to-end (real Chrome, real stack, Mailpit and `npx supabase functions serve` running): `npm run test:e2e`
- Bundle guard (after building both apps): `npm run check:bundles` fails on server-only code or privileged keys in `dist/apps/*`
- Before saying a task is done: unit tests, typecheck, `check:service-role` and `db:test` must pass, plus `nx run-many -t build lint test`, `check:bundles` after a build, `test:integration` when auth or the Edge Functions changed, and `test:e2e` when app behaviour changed.

## Never

- Never use the `service_role` key or a privileged DB connection outside `supabase/functions/`.
- Never disable, loosen or skip an RLS policy or test to make something pass.
- Never edit a migration that has already been committed. Write a new one.
- Never import one app from another; shared code goes in `packages/`.
- Never call Supabase from components directly; use the repositories in `packages/data-access` (injected via `packages/angular-core`).
- Never import `@supabase/*`, `drizzle-orm` or `postgres` in an app; `@nx/enforce-module-boundaries` (see `eslint.config.mjs`) rejects it.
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
- `packages/data-access`: typed supabase-js repositories, the ONLY way apps touch data (see `LabelsRepository`; `ScheduleRepository` for tracks, rooms, session types, speakers, sessions and a session's ordered speakers via the `set_session_speakers` function; `BookmarksRepository` for the signed-in person's own bookmarks: list, idempotent add and remove; `FeedbackRepository` for session feedback: own rows, idempotent upsert, and for organisers the summary, entries with author names and code renewal; `PollsRepository` for polls: tables read, own votes, `vote` and `results` through the `cast_poll_vote` and `poll_results` functions, and the organiser writes)
- `packages/auth`: sign-in, MFA and secondary-email verification client
- `packages/ui`: shared Ionic components: event theme, sign-in and MFA screens, event list, layout shells. Presentation only, no data access (see its CLAUDE.md)
- `packages/angular-core`: Angular glue shared by both apps: `CACHED_READS` / `CACHE_LIFECYCLE` (how the shells and screens read events, labels and an event's content; the attendee app supplies the cache-backed ones), `EventContentStore` (the open event's FAQ, venues and information pages for the screens), `ContentEditorStore` and `EditingStore` (manage only: every content row of the open event, the writes that change it, and whether the person may edit; display only, RLS decides), `provideSymposi()` (one Supabase client, auth client, repositories as injection tokens), `ScheduleStore` (attendee: the open event's published schedule, cache-backed), `BookmarkStore` and the `BOOKMARK_WRITES` port (attendee: the open event's bookmarks, the stored rows plus changes still queued, toggled synchronously), `FeedbackStore` and the `FEEDBACK_WRITES` port (attendee: the person's own feedback, stored rows plus queued ones) and `ScheduleEditorStore` (manage: every schedule row and its writes, online only), `PollStore` (attendee: the open event's published and ended polls, answers and own votes from the cache, online-only voting and totals held in memory only, never queued) and `PollEditorStore` (manage: every poll in every state, online only), `SessionStore`, route guards and resolvers (`requireSession`, `requireOrganiserAal2`, `eventResolver`, `eventListResolver`), the sign-in / MFA / event-list pages, and the template-based Markdown renderer
- `packages/offline`: the attendee-only local cache: Dexie database, per-table stale and refresh-interval registry, cache-first reader and the outbox, the ordered queue of the attendee's writes (stored first, sent one at a time, replayed on reconnect; kinds `bookmark.*` and `feedback.submit`; polls, answers and the person's own votes are cached read-only and are not written through the outbox; no framework, no Supabase; see its CLAUDE.md)
- `apps/attendee`, `apps/manage`: Angular 22 (zoneless) + Ionic 9 shells; the attendee app is a PWA. Sign-in, event routing at `/e/{slug}`, the organiser MFA gate and the layout shells exist. Inside an event the attendee app has a side menu (configured in `apps/attendee/src/app/event/menu.ts`: label key, route or action, icon) and the home, schedule (by day in the event zone, track filter, My schedule filter, session screen, bookmark toggle that works offline, and feedback after entering the session code, inside the window, offline too; helpers `feedbackState` and `feedbackCodeMatches` in `packages/domain`), information page, FAQ and venue screens, all read through the cache; polls (list with state, voting online only, results by the poll's rule, linked polls on the session screen; readable offline, voting and totals need a connection); further screens arrive as OpenSpec changes. Dev-only smoke screens at `/dev/smoke` The manage app's event area (`apps/manage/src/app/event/`, menu in `menu.ts`) has an overview and online-only editors for information pages, FAQ, venues, sessions, speakers, schedule lists (tracks, rooms, session types), the Polls screens (list with a state filter, editor, state control, totals) the Feedback screen (window setting, summary, entries with author, session code with renew) and the Wording screen (label overrides); viewers see the rows read-only.
- `e2e`: Playwright tests (`type:e2e`)