// specs/identity/sign-in/spec.md against the real local stack.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { AuthClient } from '@symposi/auth';
import {
  addMembership, ageSignInCode, claims, cleanup, clientFor, makeEvent, mailCount, memoryStorage, preflight,
  signInCode, signInWithCode, sql, stack, track, uniqueEmail, waitForMail,
} from './harness';

before(preflight);
after(cleanup);

/** Requests a code through the real flow and returns it (without entering it). */
async function requestCode(auth: AuthClient, email: string) {
  const before = await mailCount(email);
  const res = await auth.requestEmailCode(email);
  assert.equal(res.ok, true, 'code request accepted');
  return signInCode(await waitForMail(email, before));
}

async function trackByEmail(email: string) {
  const [u] = await sql`select id from auth.users where email = ${email}`;
  if (u) track(u.id);
  return u?.id as string | undefined;
}

// ---------------------------------------------------------- supported sign-in methods

test('email code: the person gets an AAL1 session', async () => {
  const person = await signInWithCode();
  assert.equal(claims(person.session).aal, 'aal1');
});

test('email code: the email contains the code and no link', async () => {
  const email = uniqueEmail('nolink');
  const before = await mailCount(email);
  await new AuthClient(clientFor()).requestEmailCode(email);
  const mail = await waitForMail(email, before);
  await trackByEmail(email);
  assert.match(mail.html, /\d{8}/, 'code present');
  for (const body of [mail.html, mail.text]) {
    assert.ok(!/https?:\/\//i.test(body.replace(/<!--[\s\S]*?-->/g, '')), 'no URL in the email');
    assert.ok(!/<a\s/i.test(body), 'no anchor tag in the email');
  }
});

test('Google: sign-in redirects to Google (the handshake itself cannot be automated)', async () => {
  const res = await fetch(`${stack().apiUrl}/auth/v1/authorize?provider=google&redirect_to=http://127.0.0.1:3000`, {
    redirect: 'manual',
    headers: { apikey: stack().anonKey },
  });
  assert.ok([302, 303].includes(res.status), `redirect, got ${res.status}`);
  assert.match(res.headers.get('location') ?? '', /^https:\/\/accounts\.google\.com\//);
});

test('password sign-in is rejected for an account created by code', async () => {
  const person = await signInWithCode();
  const { error } = await clientFor().auth.signInWithPassword({ email: person.email, password: 'a-password-nobody-set-1' });
  assert.equal(error?.code, 'invalid_credentials');
});

test('password sign-up cannot bypass email proof', async () => {
  const email = uniqueEmail('pw');
  const client = clientFor();
  const signUp = await client.auth.signUp({ email, password: 'Passw0rd-probe-123' });
  if (signUp.data.user) track(signUp.data.user.id);
  const { error } = await client.auth.signInWithPassword({ email, password: 'Passw0rd-probe-123' });
  assert.equal(error?.code, 'email_not_confirmed');
  const [row] = await sql`select verified_at from public.user_emails where email = ${email}`;
  assert.equal(row?.verified_at, null, 'the address stays unverified');
});

// ------------------------------------------------------ first sign-in creates the account

test('first sign-in creates one account, one profile and a verified primary email', async () => {
  const person = await signInWithCode();
  const [counts] = await sql`select
    (select count(*) from public.profiles where user_id = ${person.userId})::int as profiles,
    (select count(*) from public.profile_private where user_id = ${person.userId})::int as private,
    (select count(*) from public.user_emails where user_id = ${person.userId} and verified_at is not null)::int as verified`;
  assert.deepEqual({ ...counts }, { profiles: 1, private: 1, verified: 1 });
});

test('first sign-in links memberships registered for that email', async () => {
  const email = uniqueEmail('invited');
  const { orgId, eventId } = await makeEvent();
  await addMembership(orgId, eventId, { email }, ['attendee']);
  const person = await signInWithCode(email);
  const [m] = await sql`select user_id, email from public.event_memberships where event_id = ${eventId}`;
  assert.equal(m.user_id, person.userId);
  assert.equal(m.email, null);
});

test('a code requested but never entered verifies nothing and links nothing', async () => {
  const email = uniqueEmail('unread');
  const { orgId, eventId } = await makeEvent();
  await addMembership(orgId, eventId, { email }, ['attendee']);
  await requestCode(new AuthClient(clientFor()), email);
  await trackByEmail(email);
  const [row] = await sql`select verified_at from public.user_emails where email = ${email}`;
  assert.equal(row?.verified_at ?? null, null, 'no verified email row');
  const [m] = await sql`select user_id from public.event_memberships where event_id = ${eventId}`;
  assert.equal(m.user_id, null, 'membership still unlinked');
});

test('signing in again with the same email reaches the same account (the Google half needs a real Google login)', async () => {
  const first = await signInWithCode();
  await ageSignInCode(first.email); // skip the 60 second minimum interval
  const second = await signInWithCode(first.email);
  assert.equal(second.userId, first.userId);
  const [{ count }] = await sql`select count(*)::int as count from public.profiles where user_id = ${first.userId}`;
  assert.equal(count, 1);
});

// ---------------------------------------------------------------- code rules

test('wrong code is rejected with auth.error.code_invalid', async () => {
  const email = uniqueEmail('wrong');
  const auth = new AuthClient(clientFor());
  const code = await requestCode(auth, email);
  await trackByEmail(email);
  const res = await auth.verifyEmailCode(email, code === '00000000' ? '11111111' : '00000000');
  assert.deepEqual(res.ok, false);
  assert.equal(!res.ok && res.labelKey, 'auth.error.code_invalid');
});

test('an expired code is rejected with the same label key', async () => {
  const email = uniqueEmail('expired');
  const auth = new AuthClient(clientFor());
  const code = await requestCode(auth, email);
  await trackByEmail(email);
  await ageSignInCode(email);
  const res = await auth.verifyEmailCode(email, code);
  assert.equal(!res.ok && res.labelKey, 'auth.error.code_invalid');
});

test('a code that already worked cannot be used again', async () => {
  const email = uniqueEmail('reuse');
  const auth = new AuthClient(clientFor());
  const code = await requestCode(auth, email);
  assert.equal((await auth.verifyEmailCode(email, code)).ok, true);
  await trackByEmail(email);
  const again = await new AuthClient(clientFor()).verifyEmailCode(email, code);
  assert.equal(again.ok, false);
});

test('a code for one address cannot sign in another', async () => {
  const a = uniqueEmail('addr-a');
  const b = uniqueEmail('addr-b');
  const auth = new AuthClient(clientFor());
  const codeA = await requestCode(auth, a);
  await requestCode(auth, b);
  await Promise.all([trackByEmail(a), trackByEmail(b)]);
  const res = await auth.verifyEmailCode(b, codeA);
  assert.equal(res.ok, false);
});

test('a second code for the same address within 60 seconds is refused and sends no email', async () => {
  const email = uniqueEmail('rapid');
  const auth = new AuthClient(clientFor());
  await requestCode(auth, email);
  await trackByEmail(email);
  const before = await mailCount(email);
  const res = await auth.requestEmailCode(email);
  assert.equal(!res.ok && res.labelKey, 'auth.error.too_many_requests');
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await mailCount(email), before, 'no second email');
});

test('too many verification attempts from one client are rejected', { skip: 'Auth enforces its per-IP limits only when the platform sets a rate-limit header: hosted does, the local stack does not (35 wrong codes all returned 403, never 429). Verify on hosted staging; see docs/platform-repo-handover.md.' }, () => {});

// ------------------------------------------------------------------- sessions

async function persistentSignIn(storage: Storage, email = uniqueEmail('session')) {
  const supabase = clientFor({ storage });
  const auth = new AuthClient(supabase, { storage });
  const code = await requestCode(auth, email);
  const res = await auth.verifyEmailCode(email, code);
  assert.equal(res.ok, true);
  track(res.ok ? res.value.user.id : '');
  return { supabase, auth, session: res.ok ? res.value : null!, email };
}

test('the session survives an app restart', async () => {
  const storage = memoryStorage();
  const first = await persistentSignIn(storage);
  const restarted = new AuthClient(clientFor({ storage }), { storage });
  const session = await restarted.getSession();
  assert.equal(session?.user.id, first.session.user.id, 'still signed in with no new code');
});

test('sign-out revokes the refresh token and clears the stored session', async () => {
  const storage = memoryStorage();
  const { auth, session } = await persistentSignIn(storage);
  assert.equal((await auth.signOut()).ok, true);
  assert.equal(await auth.getStoredSession(), null, 'nothing left in storage');
  const { error } = await clientFor().auth.refreshSession({ refresh_token: session.refresh_token });
  assert.ok(error, 'the old refresh token no longer works');
});

test('offline with an expired access token: still signed in from storage, refresh deferred until the network returns', async () => {
  const storage = memoryStorage();
  const { auth, session } = await persistentSignIn(storage);
  const key = [...Array(storage.length).keys()].map((i) => storage.key(i)!).find((k) => k.endsWith('auth-token'))!;
  const stored = JSON.parse(storage.getItem(key)!);
  storage.setItem(key, JSON.stringify({ ...stored, expires_at: Math.floor(Date.now() / 1000) - 60 }));

  let networkCalls = 0;
  const { createClient } = await import('@supabase/supabase-js');
  const WebSocket = (await import('ws')).default;
  const offlineSupabase = createClient(stack().apiUrl, stack().anonKey, {
    auth: { storage: storage as never, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async () => { networkCalls++; throw new TypeError('Failed to fetch'); } },
    realtime: { transport: WebSocket as never },
  });
  const offline = new AuthClient(offlineSupabase, { storage });
  const stillIn = await offline.getStoredSession();
  assert.equal(stillIn?.session.user.id, session.user.id, 'reported as signed in');
  assert.equal(stillIn?.expired, true, 'flagged as expired so the app makes no data requests');
  assert.equal(networkCalls, 0, 'reading it made no network call');

  const online = new AuthClient(clientFor({ storage }), { storage });
  const refreshed = await online.getSession();
  assert.ok(refreshed, 'once the network returns the session refreshes');
  assert.notEqual(refreshed.access_token, session.access_token);
  assert.ok((refreshed.expires_at ?? 0) * 1000 > Date.now());
  void auth;
});

// ------------------------------------------- client claims are not authorisation

test('a client that claims to be an organiser is still denied by the database', async () => {
  const { orgId, eventId } = await makeEvent();
  const attendee = await signInWithCode();
  await addMembership(orgId, eventId, { userId: attendee.userId }, ['attendee']);

  const renamed = await attendee.supabase.from('events').update({ name: 'Hijacked' }).eq('id', eventId).select();
  assert.deepEqual(renamed.data, [], 'no row updated');
  const promote = await attendee.supabase.from('event_memberships').update({ roles: ['organiser_owner'] }).eq('user_id', attendee.userId).select();
  assert.deepEqual(promote.data, [], 'cannot promote themselves');
  const grant = await attendee.supabase.from('event_memberships').insert({ organisation_id: orgId, event_id: eventId, user_id: attendee.userId, roles: ['organiser_owner'] });
  assert.ok(grant.error, 'cannot create an organiser membership');
  const [row] = await sql`select name, (select roles from public.event_memberships where user_id = ${attendee.userId}) as roles from public.events where id = ${eventId}`;
  assert.equal(row.name, 'Test event');
  assert.deepEqual(row.roles, ['attendee']);
});

test('a user of another organisation gets no rows for an event they do not belong to', async () => {
  const mine = await makeEvent();
  const theirs = await makeEvent();
  const person = await signInWithCode();
  await addMembership(mine.orgId, mine.eventId, { userId: person.userId }, ['attendee']);
  const res = await person.supabase.from('events').select('id').eq('id', theirs.eventId);
  assert.deepEqual(res.data, []);
});

test('an attendee with an AAL1 session reads their event', async () => {
  const { orgId, eventId } = await makeEvent();
  const person = await signInWithCode();
  await addMembership(orgId, eventId, { userId: person.userId }, ['attendee']);
  assert.equal(claims(person.session).aal, 'aal1');
  const res = await person.supabase.from('events').select('id').eq('id', eventId);
  assert.equal(res.data?.length, 1);
});
