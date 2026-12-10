// Writes apps/<app>/src/environments/environment.ts from environment variables, for hosted builds.
// Overwrites the committed placeholder, so run it in CI (Vercel), not in a working copy you commit from.
// Usage: SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/write-prod-env.mjs <attendee|manage>
import { writeFileSync } from 'node:fs';

const app = process.argv[2];
const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (!['attendee', 'manage'].includes(app) || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('Usage: write-prod-env.mjs <attendee|manage>, with SUPABASE_URL and SUPABASE_ANON_KEY set');
  process.exit(1);
}

const environment = { supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY, demoEventId: '' };
writeFileSync(`apps/${app}/src/environments/environment.ts`, `export const environment = ${JSON.stringify(environment, null, 2)};\n`);
console.log(`Wrote environment.ts for ${app}`);
