// specs/identity/multi-factor-auth/spec.md against the real local stack.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mfaStep } from '@symposi/auth';
import { addMembership, claims, cleanup, makeEvent, preflight, signInAgain, signInWithCode, sql, totp, type Person } from './harness';

before(preflight);
after(cleanup);

/** Enrols and confirms a TOTP factor; the person's session becomes AAL2. */
async function enrolAndConfirm(person: Person) {
  const enrolment = await person.auth.enrolTotp('test');
  assert.equal(enrolment.ok, true);
  if (!enrolment.ok) throw new Error('enrol failed');
  const confirmed = await person.auth.verifyTotp(enrolment.value.factorId, totp(enrolment.value.secret));
  assert.equal(confirmed.ok, true, 'enrolment confirmed');
  return enrolment.value;
}

async function currentAal(person: Person) {
  const { data } = await person.supabase.auth.getSession();
  return claims(data.session!).aal;
}

/** An organiser (owner) of a fresh live event, with a confirmed factor, signed in at AAL1 again. */
async function organiserWithFactorAtAal1() {
  const event = await makeEvent();
  const first = await signInWithCode();
  await addMembership(event.orgId, event.eventId, { userId: first.userId }, ['organiser_owner']);
  const factor = await enrolAndConfirm(first);
  const again = await signInAgain(first.email);
  return { ...event, person: again, factor, secret: factor.secret };
}

const rename = (p: Person, eventId: string, name: string) => p.supabase.from('events').update({ name }).eq('id', eventId).select();

// ------------------------------------------------------------------- enrolment

test('enrol and confirm: the factor becomes verified and the session is AAL2', async () => {
  const person = await signInWithCode();
  assert.equal(await currentAal(person), 'aal1');
  await enrolAndConfirm(person);
  assert.equal(await currentAal(person), 'aal2');
  const factors = await person.auth.listVerifiedFactors();
  assert.equal(factors.ok && factors.value.length, 1);
});

test('a factor that was never confirmed grants nothing', async () => {
  const event = await makeEvent();
  const first = await signInWithCode();
  await addMembership(event.orgId, event.eventId, { userId: first.userId }, ['organiser_owner']);
  assert.equal((await first.auth.enrolTotp()).ok, true); // never confirmed
  const again = await signInAgain(first.email);
  const level = await again.auth.getAssuranceLevel();
  assert.deepEqual(level.ok && level.value, { current: 'aal1', next: 'aal1' }, 'no challenge is possible, so AAL2 is out of reach');
  assert.deepEqual((await rename(again, event.eventId, 'Nope')).data, [], 'organiser operation denied');
});

test('a wrong code during enrolment leaves the factor unverified', async () => {
  const person = await signInWithCode();
  const enrolment = await person.auth.enrolTotp();
  assert.ok(enrolment.ok);
  const real = totp(enrolment.value.secret);
  const res = await person.auth.verifyTotp(enrolment.value.factorId, real === '000000' ? '111111' : '000000');
  assert.equal(!res.ok && res.labelKey, 'auth.error.mfa_code_invalid');
  const factors = await person.auth.listVerifiedFactors();
  assert.equal(factors.ok && factors.value.length, 0);
});

// ------------------------------------------------------------ AAL2 for organisers

test('challenge at sign-in: a valid code gives an AAL2 session and organiser operations succeed', async () => {
  const { eventId, person, secret } = await organiserWithFactorAtAal1();
  const level = await person.auth.getAssuranceLevel();
  assert.deepEqual(level.ok && level.value, { current: 'aal1', next: 'aal2' });
  const factors = await person.auth.listVerifiedFactors();
  assert.ok(factors.ok);
  assert.equal((await person.auth.verifyTotp(factors.value[0].id, totp(secret, 1))).ok, true);
  assert.equal(await currentAal(person), 'aal2');
  const res = await rename(person, eventId, 'Renamed by organiser');
  assert.equal(res.data?.length, 1, 'organiser operation succeeds at AAL2');
});

test('an organiser with a factor but only the first step is denied and told to complete the challenge', async () => {
  const { eventId, person } = await organiserWithFactorAtAal1();
  assert.deepEqual((await rename(person, eventId, 'Nope')).data, []);
  const level = await person.auth.getAssuranceLevel();
  assert.ok(level.ok);
  assert.deepEqual(mfaStep(true, level.value), { action: 'challenge', labelKey: 'auth.mfa.challenge_required' });
});

test('an organiser with no factor is denied, told to enrol, and can enrol', async () => {
  const event = await makeEvent();
  const person = await signInWithCode();
  await addMembership(event.orgId, event.eventId, { userId: person.userId }, ['organiser_owner']);
  assert.deepEqual((await rename(person, event.eventId, 'Nope')).data, []);
  const level = await person.auth.getAssuranceLevel();
  assert.ok(level.ok);
  assert.deepEqual(mfaStep(true, level.value), { action: 'enrol', labelKey: 'auth.mfa.enrol_required' });
  assert.equal((await person.auth.enrolTotp()).ok, true, 'enrolment itself is allowed at AAL1');
});

test('AAL2 on one event does not extend to an event the organiser does not run', async () => {
  const mine = await makeEvent();
  const other = await makeEvent();
  const first = await signInWithCode();
  await addMembership(mine.orgId, mine.eventId, { userId: first.userId }, ['organiser_owner']);
  await enrolAndConfirm(first); // AAL2 now
  assert.equal(await currentAal(first), 'aal2');
  assert.equal((await rename(first, mine.eventId, 'Mine')).data?.length, 1);
  assert.deepEqual((await first.supabase.from('events').select('id').eq('id', other.eventId)).data, [], 'cannot see it');
  assert.deepEqual((await rename(first, other.eventId, 'Theirs')).data, [], 'cannot change it');
});

// ------------------------------------------------------------- other roles

test('an attendee with no factor reads their event at AAL1', async () => {
  const { orgId, eventId } = await makeEvent();
  const person = await signInWithCode();
  await addMembership(orgId, eventId, { userId: person.userId }, ['attendee']);
  assert.equal(((await person.supabase.from('events').select('id').eq('id', eventId)).data ?? []).length, 1);
});

test('an attendee who enrols voluntarily gains no extra access', async () => {
  const { orgId, eventId } = await makeEvent();
  const person = await signInWithCode();
  await addMembership(orgId, eventId, { userId: person.userId }, ['attendee']);
  await enrolAndConfirm(person);
  assert.equal(await currentAal(person), 'aal2');
  assert.deepEqual((await rename(person, eventId, 'Nope')).data, [], 'still cannot edit the event');
});

// ------------------------------------------------------------ attempt limits

test('repeated wrong TOTP codes are eventually refused', { skip: 'Not enforced by the local Auth server: 40 wrong codes in a row all returned 422 mfa_verification_failed, never 429, because Auth\'s limits are per-IP and need a rate-limit header that only the hosted platform sets. Must be verified on hosted staging (docs/platform-repo-handover.md). A per-user lockout would need an Auth MFA verification-attempt hook, which is not part of this change.' }, () => {});

// --------------------------------------------------------- factor removal

test('removing a verified factor from an AAL1 session is rejected', async () => {
  const { person } = await organiserWithFactorAtAal1();
  const factors = await person.auth.listVerifiedFactors();
  assert.ok(factors.ok);
  const res = await person.auth.removeFactor(factors.value[0].id);
  assert.equal(res.ok, false);
  const [{ count }] = await sql`select count(*)::int as count from auth.mfa_factors where user_id = ${person.userId} and status = 'verified'`;
  assert.equal(count, 1, 'the factor remains');
});

test('removing it from an AAL2 session works, and later sessions stay AAL1', async () => {
  const person = await signInWithCode();
  const enrolment = await enrolAndConfirm(person); // AAL2
  assert.equal((await person.auth.removeFactor(enrolment.factorId)).ok, true);
  const again = await signInAgain(person.email);
  const level = await again.auth.getAssuranceLevel();
  assert.deepEqual(level.ok && level.value, { current: 'aal1', next: 'aal1' });
});

test("a user cannot remove another user's factor", async () => {
  const owner = await signInWithCode();
  const factor = await enrolAndConfirm(owner);
  const intruder = await signInWithCode();
  await enrolAndConfirm(intruder); // intruder is AAL2 themselves, to rule out an AAL error
  const res = await intruder.auth.removeFactor(factor.factorId);
  assert.equal(res.ok, false);
  const [{ count }] = await sql`select count(*)::int as count from auth.mfa_factors where id = ${factor.factorId}`;
  assert.equal(count, 1, "the owner's factor remains");
});
