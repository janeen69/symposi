// Tampered-client and cross-organisation scenarios against RLS, with real sessions.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addMembership, claims, cleanup, makeEvent, preflight, signInAgain, signInWithCode, stack, totp } from './harness';

before(preflight);
after(cleanup);

/** An AAL2 organiser (owner) of their own fresh event. */
async function aal2Organiser() {
  const event = await makeEvent();
  const person = await signInWithCode();
  await addMembership(event.orgId, event.eventId, { userId: person.userId }, ['organiser_owner']);
  const enrolment = await person.auth.enrolTotp();
  assert.ok(enrolment.ok);
  assert.equal((await person.auth.verifyTotp(enrolment.value.factorId, totp(enrolment.value.secret))).ok, true);
  const { data } = await person.supabase.auth.getSession();
  assert.equal(claims(data.session!).aal, 'aal2');
  return { ...event, person, accessToken: data.session!.access_token };
}

test('an AAL2 organiser of organisation A gets no rows, and changes nothing, in organisation B', async () => {
  const a = await aal2Organiser();
  const b = await makeEvent();
  const other = await signInWithCode();
  await addMembership(b.orgId, b.eventId, { userId: other.userId }, ['attendee']);

  const { supabase } = a.person;
  assert.equal((await supabase.from('events').select('id').eq('id', a.eventId)).data?.length, 1, 'control: sees their own event');
  assert.deepEqual((await supabase.from('events').select('id').eq('id', b.eventId)).data, []);
  assert.deepEqual((await supabase.from('event_memberships').select('id').eq('event_id', b.eventId)).data, []);
  assert.deepEqual((await supabase.from('organisations').select('id').eq('id', b.orgId)).data, []);
  assert.deepEqual((await supabase.from('events').update({ name: 'Hijacked' }).eq('id', b.eventId).select()).data, []);
  const add = await supabase.from('event_memberships').insert({ organisation_id: b.orgId, event_id: b.eventId, user_id: a.person.userId, roles: ['organiser_owner'] });
  assert.ok(add.error, 'cannot add themselves to the other organisation');
  assert.deepEqual((await supabase.from('profiles').select('user_id').eq('user_id', other.userId)).data, [], 'the other organisation’s attendee profile is not visible');
});

test('a token with a tampered claim is rejected outright, not merely under-privileged', async () => {
  const organiser = await signInWithCode();
  const { orgId, eventId } = await makeEvent();
  await addMembership(orgId, eventId, { userId: organiser.userId }, ['organiser_owner']);
  const { data } = await organiser.supabase.auth.getSession();
  const [header, payload, signature] = data.session!.access_token.split('.');
  const edited = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.equal(edited.aal, 'aal1');
  edited.aal = 'aal2'; // pretend MFA was completed
  const forged = [header, Buffer.from(JSON.stringify(edited)).toString('base64url'), signature].join('.');

  const res = await fetch(`${stack().apiUrl}/rest/v1/events?id=eq.${eventId}`, {
    method: 'PATCH',
    headers: { apikey: stack().anonKey, Authorization: `Bearer ${forged}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ name: 'Forged AAL2' }),
  });
  assert.ok([401, 403].includes(res.status), `forged token refused, got ${res.status}`);
  const genuine = await organiser.supabase.from('events').update({ name: 'Genuine AAL1' }).eq('id', eventId).select();
  assert.deepEqual(genuine.data, [], 'and the genuine AAL1 token is denied by policy');
});

test('a genuine AAL2 token works where the forged one did not, and a later AAL1 session is denied again', async () => {
  const a = await aal2Organiser();
  assert.equal((await a.person.supabase.from('events').update({ name: 'Renamed' }).eq('id', a.eventId).select()).data?.length, 1);
  const again = await signInAgain(a.person.email);
  assert.deepEqual((await again.supabase.from('events').update({ name: 'Denied' }).eq('id', a.eventId).select()).data, []);
});
