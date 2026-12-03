// Fails if the service_role key/role is referenced anywhere except supabase/functions.
// CLAUDE.md: "Never use the service_role key or a privileged DB connection outside supabase/functions/."
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['apps', 'packages', 'supabase/migrations', 'supabase/tests', 'supabase/seed.sql'];
const skipDirs = new Set(['node_modules', 'dist', '.git']);
const pattern = /service_role/i;
const hits = [];

function scan(path) {
  let stat;
  try { stat = statSync(path); } catch { return; }
  if (stat.isDirectory()) {
    for (const name of readdirSync(path)) if (!skipDirs.has(name)) scan(join(path, name));
  } else {
    readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
      if (pattern.test(line)) hits.push(`${path}:${i + 1}: ${line.trim()}`);
    });
  }
}

roots.forEach(scan);
if (hits.length) {
  console.error('service_role referenced outside supabase/functions:\n' + hits.join('\n'));
  process.exit(1);
}
console.log('ok: no service_role references outside supabase/functions');
