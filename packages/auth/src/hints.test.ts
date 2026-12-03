import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { mfaStep, roleHints } from './hints';

test('roleHints separates organiser and participant events', () => {
  const h = roleHints([
    { event_id: 'e1', roles: ['organiser_owner'] },
    { event_id: 'e2', roles: ['attendee'] },
    { event_id: 'e3', roles: ['speaker', 'organiser_viewer'] },
  ]);
  assert.deepEqual(h.organiserEventIds, ['e1', 'e3']);
  assert.deepEqual(h.participantEventIds, ['e2', 'e3']);
  assert.equal(h.isOrganiserSomewhere, true);
  assert.equal(roleHints([{ event_id: 'e', roles: ['attendee'] }]).isOrganiserSomewhere, false);
  assert.equal(roleHints([]).isOrganiserSomewhere, false);
});

test('mfaStep: attendees and AAL2 sessions need nothing', () => {
  assert.deepEqual(mfaStep(false, { current: 'aal1', next: 'aal1' }), { action: 'none' });
  assert.deepEqual(mfaStep(true, { current: 'aal2', next: 'aal2' }), { action: 'none' });
});

test('mfaStep: an organiser with a factor is challenged, one without is sent to enrol', () => {
  assert.deepEqual(mfaStep(true, { current: 'aal1', next: 'aal2' }), { action: 'challenge', labelKey: 'auth.mfa.challenge_required' });
  assert.deepEqual(mfaStep(true, { current: 'aal1', next: 'aal1' }), { action: 'enrol', labelKey: 'auth.mfa.enrol_required' });
  assert.deepEqual(mfaStep(true, { current: null, next: null }), { action: 'enrol', labelKey: 'auth.mfa.enrol_required' });
});

test('hints are documented as display-only and never feed the client', () => {
  const hints = readFileSync(join(__dirname, 'hints.ts'), 'utf8');
  assert.match(hints, /DISPLAY HINTS ONLY/);
  assert.match(hints, /not authorisation/i);
  const client = readFileSync(join(__dirname, 'client.ts'), 'utf8');
  assert.ok(!/from '\.\/hints'/.test(client), 'AuthClient must not depend on role hints');
  assert.ok(!/roleHints|mfaStep/.test(client), 'no access decision inside the client');
});
