// specs/dev-tooling/local-dev-login against the real local stack. Needs `npm run db:reset` (the demo seed).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { AuthClient } from '@symposi/auth';
import { claims, cleanup, clientFor, mailCount, preflight, signInCode, sql, waitForMail } from './harness';

before(preflight);
after(cleanup);

const DEMO_ORGANISER = 'demo-organiser@example.test';
const DEMO_ATTENDEE = 'demo-attendee@example.test';
const DEMO_DRAFT_POLL = '00000000-0000-0000-0000-00000000d303';

/** Runs the helper; the sign-in code request is limited to one a minute per address, so age the last one first. */
async function devLogin(persona: string, email: string) {
  await sql`update auth.users set confirmation_sent_at = now() - interval '20 minutes', recovery_sent_at = now() - interval '20 minutes' where email = ${email}`;
  const run = spawnSync('node', ['scripts/dev-login.mjs', persona], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const line = run.stdout.split('\n').find((l) => l.startsWith('localStorage.setItem('))!;
  const [, json] = line.match(/^localStorage\.setItem\("[^"]+", (".*")\);$/)!;
  return JSON.parse(JSON.parse(json)) as { access_token: string };
}

test('the organiser persona reaches AAL2 and sees organiser-only rows', async () => {
  const session = await devLogin('organiser', DEMO_ORGANISER);
  assert.equal((claims(session as never) as { aal: string }).aal, 'aal2');
  const client = clientFor({ accessToken: session.access_token });
  const { data } = await client.from('polls').select('id').eq('id', DEMO_DRAFT_POLL);
  assert.equal(data?.length, 1, 'a draft poll is organiser-only and is visible at AAL2');
});

test('the attendee persona stays AAL1 and has no organiser access', async () => {
  const session = await devLogin('attendee', DEMO_ATTENDEE);
  assert.equal((claims(session as never) as { aal: string }).aal, 'aal1');
  const { data } = await clientFor({ accessToken: session.access_token }).from('polls').select('id').eq('id', DEMO_DRAFT_POLL);
  assert.equal(data?.length, 0);
});

test('the demo organiser at AAL1 is still denied organiser rows', async () => {
  // Not the harness's signInWithCode: it tracks the user and cleanup() would delete the seeded demo account.
  await sql`update auth.users set confirmation_sent_at = now() - interval '20 minutes', recovery_sent_at = now() - interval '20 minutes' where email = ${DEMO_ORGANISER}`;
  const supabase = clientFor();
  const auth = new AuthClient(supabase);
  const before = await mailCount(DEMO_ORGANISER);
  assert.equal((await auth.requestEmailCode(DEMO_ORGANISER)).ok, true);
  const verified = await auth.verifyEmailCode(DEMO_ORGANISER, signInCode(await waitForMail(DEMO_ORGANISER, before)));
  assert.equal(verified.ok, true);
  if (!verified.ok) return;
  assert.equal((claims(verified.value) as { aal: string }).aal, 'aal1');
  const { data } = await supabase.from('polls').select('id').eq('id', DEMO_DRAFT_POLL);
  assert.equal(data?.length, 0, 'AAL1 does not unlock the draft poll');
});

test('the helper refuses a non-loopback Supabase URL before any request', () => {
  const run = spawnSync('node', ['-e', "import('./scripts/dev-login-lib.mjs').then((m) => m.assertLoopback('https://abc.supabase.co', 'Supabase URL'))"], { encoding: 'utf8' });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /loopback/);
});
