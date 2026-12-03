// Privileged database connection. This is one of the only places in the repo allowed to
// bypass RLS (CLAUDE.md: privileged access only inside supabase/functions). Callers MUST
// have authenticated the user from the JWT first and must scope every query by that id.
import postgres from 'npm:postgres@3.4.5';

export function connect() {
  return postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 1, prepare: false });
}
