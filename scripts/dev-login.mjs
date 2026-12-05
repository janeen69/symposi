// Signs in as a demo persona against the LOCAL stack and prints the session.
// Usage: npm run dev:login <attendee|organiser|demo email>
// Real flow only: request the emailed code through Auth, read it from Mailpit, verify it, and for the
// organiser answer the TOTP challenge with the fixed dev secret (AAL2). Anon key only; local only.
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { DEV_TOTP_SECRET, assertLoopback, resolvePersona, storageKeyFor, totp } from './dev-login-lib.mjs';

const fail = (message) => {
  console.error(`dev:login: ${message}`);
  process.exit(1);
};

try {
  const persona = resolvePersona(process.argv[2]);

  let status;
  try {
    status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    fail('could not read `npx supabase status`. Start the stack first: npm run db:start');
  }
  const apiUrl = status.API_URL;
  const anonKey = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
  const mailUrl = status.MAILPIT_URL ?? 'http://127.0.0.1:54324';
  assertLoopback(apiUrl, 'Supabase URL');
  assertLoopback(mailUrl, 'Mailpit URL');

  const reach = async (url, what) => {
    try {
      await fetch(url, { signal: AbortSignal.timeout(5000) });
    } catch {
      fail(`${what} is not reachable at ${url}.`);
    }
  };
  await reach(`${apiUrl}/auth/v1/health`, 'Supabase Auth');
  await reach(`${mailUrl}/api/v1/messages`, 'Mailpit');

  const supabase = createClient(apiUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    // Node before 22 has no native WebSocket, which supabase-js's realtime module needs (same as the test harness).
    realtime: { transport: WebSocket },
  });
  const email = persona.email;
  const mailCount = async () => (await (await fetch(`${mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()).messages_count ?? 0;

  const before = await mailCount();
  const sent = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (sent.error) fail(`requesting the sign-in code failed: ${sent.error.message}${sent.error.status === 429 ? ' (wait a minute and retry)' : ''}`);

  let code;
  for (const deadline = Date.now() + 15000; !code && Date.now() < deadline; await new Promise((r) => setTimeout(r, 250))) {
    const found = await (await fetch(`${mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if ((found.messages_count ?? 0) > before) {
      const detail = await (await fetch(`${mailUrl}/api/v1/message/${found.messages[0].ID}`)).json();
      code = (detail.HTML ?? '').match(/letter-spacing[^>]*>\s*(\d{8})\s*</)?.[1] ?? (detail.Text ?? '').match(/\b(\d{8})\b/)?.[1];
      if (!code) fail('the email arrived but holds no 8-digit code.');
    }
  }
  if (!code) fail(`no email to ${email} within 15 seconds. Is Mailpit receiving mail?`);

  const verified = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
  if (verified.error) fail(`verifying the code failed: ${verified.error.message}`);

  if (persona.factor) {
    const factors = await supabase.auth.mfa.listFactors();
    const factor = factors.data?.totp?.[0];
    if (!factor) fail('the organiser has no verified authenticator factor. Run npm run db:reset to re-seed it.');
    const challenge = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (challenge.error) fail(`MFA challenge failed: ${challenge.error.message}`);
    const answered = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.data.id, code: totp(DEV_TOTP_SECRET) });
    if (answered.error) fail(`MFA code was refused (is the seeded secret out of step with DEV_TOTP_SECRET?): ${answered.error.message}`);
  }

  const { data } = await supabase.auth.getSession();
  if (!data.session) fail('signed in, but no session was returned.');
  const level = JSON.parse(Buffer.from(data.session.access_token.split('.')[1], 'base64url').toString()).aal;
  if (level !== (persona.factor ? 'aal2' : 'aal1')) fail(`expected ${persona.factor ? 'aal2' : 'aal1'} but the session is ${level}.`);
  const key = storageKeyFor(apiUrl);
  console.log(`Signed in as ${email} (${level}).\n`);
  console.log('Paste this in the browser console of the app (http://localhost:4200 or :4201), then reload:\n');
  console.log(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(data.session))});`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
