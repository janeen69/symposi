import { defineConfig } from 'drizzle-kit';

// Migrations are written to supabase/migrations so `supabase db reset` applies them.
export default defineConfig({
  dialect: 'postgresql',
  schema: './packages/db/src/schema/index.ts',
  out: './supabase/migrations',
  entities: { roles: { provider: 'supabase' } },
  // Local Supabase default; only used by introspection commands, never by `generate`.
  dbCredentials: { url: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' },
});
