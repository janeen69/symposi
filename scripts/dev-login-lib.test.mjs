import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEV_TOTP_SECRET, assertLoopback, resolvePersona, storageKeyFor, totp } from './dev-login-lib.mjs';

test('accepts loopback addresses', () => {
  for (const u of ['http://localhost:54321', 'http://127.0.0.1:54321', 'http://[::1]:54321']) {
    assert.doesNotThrow(() => assertLoopback(u, 'x'), u);
  }
});

test('rejects anything else, including look-alikes', () => {
  for (const u of ['https://abc.supabase.co', 'http://127.0.0.1.evil.com', 'http://localhost.evil.com', 'http://10.0.0.5:54321', 'not a url']) {
    assert.throws(() => assertLoopback(u, 'x'), undefined, u);
  }
});

test('resolves personas by name or demo email, refuses others', () => {
  assert.equal(resolvePersona('organiser').factor, true);
  assert.equal(resolvePersona('demo-attendee@example.test').name, 'attendee');
  assert.throws(() => resolvePersona('someone@example.com'));
  assert.throws(() => resolvePersona(undefined));
});

test('totp matches the RFC 6238 SHA-1 vector (secret 12345678901234567890, t=59 -> 94287082, last 6 digits)', () => {
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000), '287082');
  assert.match(totp(DEV_TOTP_SECRET), /^\d{6}$/);
});

test('storage key follows supabase-js', () => {
  assert.equal(storageKeyFor('http://127.0.0.1:54321'), 'sb-127-auth-token');
  assert.equal(storageKeyFor('http://localhost:54321'), 'sb-localhost-auth-token');
});
