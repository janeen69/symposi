// Fails if a built app bundle contains server-only code or a privileged key.
// Usage: npm run check:bundles   (after `nx build attendee manage`)
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN = [
  [/drizzle-orm|drizzle-kit/, 'drizzle (database tooling)'],
  [/sb_secret_[A-Za-z0-9_-]{20,}/, 'a Supabase secret key'],
  [/postgres(?:ql)?:\/\//, 'a database connection string'],
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(js|mjs|html|json|map)$/.test(name) && !name.endsWith('.map')) yield p;
  }
}

const roots = ['dist/apps/attendee/browser', 'dist/apps/manage/browser'].filter(existsSync);
if (roots.length === 0) { console.error('No build output found. Run: npx nx run-many -t build -p attendee manage'); process.exit(1); }

const problems = [];
for (const root of roots) {
  for (const file of files(root)) {
    const text = readFileSync(file, 'utf8');
    for (const [pattern, what] of FORBIDDEN) if (pattern.test(text)) problems.push(`${file}: contains ${what}`);
    for (const jwt of text.match(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g) ?? []) {
      try {
        const role = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).role;
        if (role && role !== 'anon') problems.push(`${file}: contains a JWT with role "${role}"`);
      } catch { /* not a JWT */ }
    }
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: no server-only code or privileged keys in ${roots.join(', ')}`);
