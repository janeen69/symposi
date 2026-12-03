import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { claims, cleanup, preflight, signInWithCode, sql } from './harness';

before(preflight);
after(cleanup);

test('smoke: a person signs up with a code read from Mailpit and gets a profile and a verified email', async () => {
  const person = await signInWithCode();
  assert.equal(claims(person.session).aal, 'aal1');
  const [profile] = await sql`select user_id from public.profiles where user_id = ${person.userId}`;
  assert.ok(profile, 'profile row exists');
  const [email] = await sql`select verified_at from public.user_emails where user_id = ${person.userId} and email = ${person.email}`;
  assert.ok(email?.verified_at, 'primary email verified');
});
