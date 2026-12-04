import { defineConfig } from '@playwright/test';

// Runs against the real local stack (npx supabase start, plus `npx supabase functions serve`).
// Uses the installed Google Chrome so no browser download is needed.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: { channel: 'chrome', trace: 'retain-on-failure' },
  webServer: [
    { command: 'npm run dev:attendee', url: 'http://localhost:4200', cwd: '..', reuseExistingServer: true, timeout: 180_000 },
    { command: 'npm run dev:manage', url: 'http://localhost:4201', cwd: '..', reuseExistingServer: true, timeout: 180_000 },
    // Production build with the service worker, for the offline tests. The e2e configuration points it at the local stack
    // (environment.local.ts, written by the dev:* scripts) and writes to its own folder, apart from the build that check:bundles inspects.
    { command: 'node scripts/write-env.mjs && npx nx build attendee --configuration=e2e --skip-nx-cache && node scripts/serve-dist.mjs dist/apps/attendee-e2e/browser 4300', url: 'http://127.0.0.1:4300', cwd: '..', reuseExistingServer: true, timeout: 240_000 },
  ],
});
