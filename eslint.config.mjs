// Workspace lint. The module-boundary rules below ARE the architecture rules from CLAUDE.md:
//   - apps never import apps (apps depend on libraries only);
//   - apps only use browser-safe libraries (platform:universal), never @symposi/db;
//   - browser-safe libraries can never import Drizzle or postgres (Drizzle never runs in a browser);
//   - attendee-only code (scope:attendee, e.g. packages/offline) is not usable from manage.
// Tags live in each project.json: type:app | type:lib, platform:universal | platform:server, scope:*.
import nx from '@nx/eslint-plugin';

export default [
  { ignores: ['**/dist', '**/.nx', '**/.angular', '**/node_modules', '**/coverage', 'packages/db/src/database.types.ts'] },
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    files: ['**/*.ts', '**/*.tsx'], // source only: config files legitimately import each other
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: false,
          // e2e reuses the integration-test harness (Mailpit, TOTP, SQL helpers); it is not an app, so apps still cannot import it.
          allow: ['^\\.\\./tests/integration/harness$'],
          depConstraints: [
            {
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: ['platform:universal'],
              // Components never call Supabase directly: apps go through packages/data-access.
              bannedExternalImports: ['@supabase/*'],
            },
            {
              sourceTag: 'platform:universal',
              onlyDependOnLibsWithTags: ['platform:universal'],
              bannedExternalImports: ['drizzle-orm', 'drizzle-orm/*', 'drizzle-kit', 'postgres'],
            },
            { sourceTag: 'platform:server', onlyDependOnLibsWithTags: ['platform:universal', 'platform:server'] },
            {
              // Presentation only: shared components receive data and text through inputs and emit events.
              sourceTag: 'type:ui',
              notDependOnLibsWithTags: ['scope:data-access', 'scope:attendee', 'scope:manage'],
              bannedExternalImports: ['@supabase/*'],
            },
            { sourceTag: 'scope:manage', notDependOnLibsWithTags: ['scope:attendee'] },
            // The offline cache is attendee-only (and so is anything tagged scope:attendee): it never talks to Supabase
            // itself (repositories are passed in as fetchers), and the repositories never depend on it.
            { sourceTag: 'scope:attendee', notDependOnLibsWithTags: ['scope:manage'], bannedExternalImports: ['@supabase/*'] },
            { sourceTag: 'scope:data-access', notDependOnLibsWithTags: ['scope:attendee'] },
          ],
        },
      ],
    },
  },
];
