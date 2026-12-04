# Symposi

Open-source core of Symposi: a multi-tenant companion app for events, built on Supabase.

- `apps/attendee`: offline-first Ionic PWA for attendees
- `apps/manage`: organiser app

## Running locally

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) (running; the local Supabase stack uses it)
- Node 24.21.0 (`nvm use` reads `.nvmrc`)

```bash
npm ci
```

### First run

1. **Start the backend and load demo data**

   ```bash
   npm run db:start   # Supabase stack (needs Docker)
   npm run db:reset   # migrations + demo seed data
   ```

2. **Configure and start the Edge Functions** (used for sign-in emails)

   ```bash
   cp supabase/.env.example supabase/.env
   cp supabase/functions/.env.example supabase/functions/.env
   ```

   Then, in a second terminal:

   ```bash
   npx supabase functions serve
   ```

3. **Start an app** (each command writes the gitignored `environment.local.ts` from `supabase status` first)

   ```bash
   npm run dev:attendee   # http://localhost:4200
   npm run dev:manage     # http://localhost:4201
   ```

4. **Sign in** via the dev-only smoke screen at `/dev/smoke` on either app. Use any email address; the emailed code appears in Mailpit at http://127.0.0.1:54324.

### Demo data

- Demo event: `spring-summit` (id `00000000-0000-0000-0000-00000000d001`)
- `demo-attendee@example.test`: attendee membership
- `demo-organiser@example.test`: organiser membership (needs TOTP enrolment before it sees content)

### Stopping

```bash
npx supabase stop
```

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run test:unit` | Unit tests |
| `npm run typecheck` | Typecheck |
| `npm run db:test` | RLS / isolation tests (pgTAP, needs the local stack) |
| `npm run test:integration` | Integration tests (needs Mailpit and functions running) |
| `npm run test:e2e` | Playwright end-to-end tests (needs Google Chrome) |
| `npx nx run-many -t build lint test` | Build, lint and test everything |
| `npm run check:bundles` | After a build: fail on server-only code or privileged keys in `dist/apps/*` |

## Troubleshooting

- Auth redirect URLs for the app ports are set in `supabase/config.jsonc`; restart the stack after changing them.
- No stack running but need the apps to compile? `node scripts/write-env.mjs --placeholder` writes empty environment values.

More detail: [docs/local-development.md](docs/local-development.md). Contributor and workflow rules: [CLAUDE.md](CLAUDE.md).

## License

AGPL-3.0-or-later
