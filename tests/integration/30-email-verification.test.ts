// specs/identity/email-verification/spec.md against the real local stack and Edge Functions.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  addMembership, cleanup, makeEvent, mailCount, preflight, signInWithCode, sql, stack, uniqueEmail,
  verificationCode, waitForMail, type Person,
} from './harness';

before(preflight);
after(cleanup);

/** Adds an unverified extra address to the person's own account, as a client would (RLS applies). */
async function addPending(person: Person, email = uniqueEmail('alt')) {
  const { error } = await person.supabase.from('user_emails').insert({ user_id: person.userId, email });
  assert.equal(error, null, 'address added');
  return email;
}

async function request(person: Person, email: string) {
  const before = await mailCount(email);
  const res = await person.auth.requestSecondaryEmailCode(email);
  return { res, before };
}

/** Requests a code and returns it, read from Mailpit. */
async function requestAndRead(person: Person, email: string) {
  const { res, before } = await request(person, email);
  assert.deepEqual(res, { ok: true, value: 'sent' });
  return verificationCode(await waitForMail(email, before));
}

const verified = async (email: string) => (await sql`select verified_at from public.user_emails where email = ${email}`)[0]?.verified_at != null;
const challenges = (email: string) => sql`select * from public.email_verification_challenges where email = ${email} order by created_at`;
const wrongCode = (real: string) => (real === '000000' ? '111111' : '000000');
/** Lets the same address be requested again without waiting 60 seconds. */
const skipInterval = (email: string) => sql`update public.email_verification_challenges set created_at = created_at - interval '2 minutes' where email = ${email}`;

// ---------------------------------------------------------------- requesting a code

test('a code for an own pending address is emailed to that address and recorded', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  assert.match(code, /^\d{6}$/);
  assert.equal((await challenges(email)).length, 1);
});

test('an address on another account gets the same answer as an unknown one, and nothing is sent', async () => {
  const alice = await signInWithCode();
  const bob = await signInWithCode();
  const bobsPending = await addPending(bob);
  const unknown = uniqueEmail('nobody');
  const foreign = await request(alice, bobsPending);
  const missing = await request(alice, unknown);
  assert.deepEqual(foreign.res, missing.res, 'identical responses: no oracle');
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await mailCount(bobsPending), foreign.before, 'nothing sent to the foreign address');
  assert.equal(await mailCount(unknown), missing.before, 'nothing sent to the unknown address');
  assert.equal((await challenges(bobsPending)).length, 0);
});

test('an already verified address is reported and nothing is sent', async () => {
  const person = await signInWithCode();
  const { res, before } = await request(person, person.email);
  assert.deepEqual(res, { ok: true, value: 'already_verified' });
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(await mailCount(person.email), before, 'no verification email was sent');
});

test('a request without a valid session is rejected', async () => {
  const res = await fetch(`${stack().apiUrl}/functions/v1/request-email-verification`, {
    method: 'POST',
    headers: { apikey: stack().anonKey, Authorization: `Bearer ${stack().anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'someone@example.test' }),
  });
  assert.equal(res.status, 401);
});

// ------------------------------------------------------------ code properties

test('an expired code is refused with auth.error.code_expired', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  await sql`update public.email_verification_challenges set expires_at = now() - interval '1 second' where email = ${email}`;
  const res = await person.auth.confirmSecondaryEmail(email, code);
  assert.equal(!res.ok && res.labelKey, 'auth.error.code_expired');
  assert.equal(await verified(email), false);
});

test('a code works once: after it verified an address it cannot verify it again', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  assert.deepEqual(await person.auth.confirmSecondaryEmail(email, code), { ok: true, value: 'verified' });
  await sql`update public.user_emails set verified_at = null where email = ${email}`; // make it unverified again
  const reuse = await person.auth.confirmSecondaryEmail(email, code);
  assert.equal(!reuse.ok && reuse.labelKey, 'auth.error.code_invalid');
  assert.equal(await verified(email), false);
});

test('a new request voids the earlier code', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const first = await requestAndRead(person, email);
  await skipInterval(email);
  const second = await requestAndRead(person, email);
  if (first !== second) {
    const old = await person.auth.confirmSecondaryEmail(email, first);
    assert.equal(!old.ok && old.labelKey, 'auth.error.code_invalid', 'the first code no longer works');
  }
  assert.deepEqual(await person.auth.confirmSecondaryEmail(email, second), { ok: true, value: 'verified' });
});

test('only a keyed hash of the code is stored', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  const [row] = await challenges(email);
  assert.match(row.code_hash, /^[0-9a-f]{64}$/);
  const [{ leaked }] = await sql`select (to_jsonb(c)::text like ${'%' + code + '%'}) as leaked from public.email_verification_challenges c where c.email = ${email}`;
  assert.equal(leaked, false, 'the plain code appears nowhere in the row');
});

// ------------------------------------------------------------------- confirming

test('the correct code verifies the address and links email-only memberships', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const { orgId, eventId } = await makeEvent();
  await addMembership(orgId, eventId, { email }, ['attendee']);
  const code = await requestAndRead(person, email);
  assert.deepEqual(await person.auth.confirmSecondaryEmail(email, code), { ok: true, value: 'verified' });
  assert.equal(await verified(email), true);
  const [m] = await sql`select user_id, email from public.event_memberships where event_id = ${eventId}`;
  assert.equal(m.user_id, person.userId, 'membership linked to the account');
  assert.equal(m.email, null);
  assert.ok((await challenges(email))[0].consumed_at, 'challenge consumed');
});

test('a wrong code leaves the address unverified, counts the attempt and answers auth.error.code_invalid', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  const res = await person.auth.confirmSecondaryEmail(email, wrongCode(code));
  assert.equal(!res.ok && res.labelKey, 'auth.error.code_invalid');
  assert.equal(await verified(email), false);
  assert.equal((await challenges(email))[0].attempts, 1);
});

test("another signed-in user cannot confirm someone else's address, even with the right code", async () => {
  const owner = await signInWithCode();
  const intruder = await signInWithCode();
  const email = await addPending(owner);
  const code = await requestAndRead(owner, email);
  const res = await intruder.auth.confirmSecondaryEmail(email, code);
  assert.equal(!res.ok && res.labelKey, 'auth.error.code_invalid');
  assert.equal(await verified(email), false);
  assert.equal((await challenges(email))[0].attempts, 0, 'the intruder did not burn the owner’s attempts');
});

test('editing the address voids the open challenge, even if edited back', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  const other = uniqueEmail('renamed');
  assert.equal((await person.supabase.from('user_emails').update({ email: other }).eq('email', email)).error, null);
  assert.ok((await challenges(email))[0].voided_at, 'challenge voided');
  assert.equal((await person.supabase.from('user_emails').update({ email }).eq('email', other)).error, null);
  const res = await person.auth.confirmSecondaryEmail(email, code);
  assert.equal(!res.ok && res.labelKey, 'auth.error.code_invalid', 'the old code does not come back to life');
  assert.equal(await verified(email), false);
});

// -------------------------------------------------------------------- limits

test('five wrong codes lock the challenge, even against the correct code, until a new code is requested', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  const code = await requestAndRead(person, email);
  for (let i = 0; i < 5; i++) {
    const res = await person.auth.confirmSecondaryEmail(email, wrongCode(code));
    assert.equal(!res.ok && res.labelKey, 'auth.error.code_invalid');
  }
  const locked = await person.auth.confirmSecondaryEmail(email, code);
  assert.equal(!locked.ok && locked.labelKey, 'auth.error.too_many_attempts');
  assert.equal(await verified(email), false);
  await skipInterval(email);
  const fresh = await requestAndRead(person, email);
  assert.deepEqual(await person.auth.confirmSecondaryEmail(email, fresh), { ok: true, value: 'verified' });
});

test('a sixth request within an hour is refused and sends nothing', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  for (let i = 0; i < 5; i++) {
    await requestAndRead(person, email);
    await skipInterval(email); // keep clear of the 60 second per-address rule; still inside the hour
  }
  const { res, before } = await request(person, email);
  assert.equal(!res.ok && res.labelKey, 'auth.error.too_many_requests');
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await mailCount(email), before, 'no sixth email');
});

test('a second request for the same address within 60 seconds is refused and sends nothing', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  await requestAndRead(person, email);
  const { res, before } = await request(person, email);
  assert.equal(!res.ok && res.labelKey, 'auth.error.too_many_requests');
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await mailCount(email), before);
});

// --------------------------------------------------------- challenge table access

test('challenge rows cannot be read, forged or changed through the API', async () => {
  const person = await signInWithCode();
  const email = await addPending(person);
  await requestAndRead(person, email);
  assert.deepEqual((await person.supabase.from('email_verification_challenges').select('*')).data, [], 'cannot read own challenge');
  const forged = await person.supabase.from('email_verification_challenges').insert({
    user_id: person.userId, email, code_hash: 'x'.repeat(64), expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  });
  assert.ok(forged.error, 'cannot forge a challenge');
  const changed = await person.supabase.from('email_verification_challenges').update({ attempts: 0, consumed_at: null }).eq('email', email).select();
  assert.deepEqual(changed.data, [], 'cannot change a challenge');
  const stranger = await signInWithCode();
  assert.deepEqual((await stranger.supabase.from('email_verification_challenges').select('*')).data, [], 'another user sees nothing');
});
