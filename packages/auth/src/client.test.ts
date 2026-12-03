import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthClient } from './client';

// A fake with only the parts AuthClient touches. `calls` records what was sent.
function fake(overrides: Record<string, unknown> = {}) {
  const calls: Record<string, unknown[]> = {};
  const rec = (name: string, result: unknown) => async (...args: unknown[]) => {
    (calls[name] ??= []).push(args[0]);
    return typeof result === 'function' ? (result as (...a: unknown[]) => unknown)(...args) : result;
  };
  const session = { access_token: 'a', refresh_token: 'r' };
  const supabase = {
    auth: {
      signInWithOtp: rec('signInWithOtp', { data: {}, error: null }),
      verifyOtp: rec('verifyOtp', { data: { session }, error: null }),
      signInWithOAuth: rec('signInWithOAuth', { data: {}, error: null }),
      signOut: rec('signOut', { error: null }),
      getSession: rec('getSession', { data: { session } }),
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
        cb('SIGNED_IN', session);
        return { data: { subscription: { unsubscribe: () => ((calls.unsub ??= []).push(1)) } } };
      },
      mfa: {
        getAuthenticatorAssuranceLevel: rec('aal', { data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null }),
        listFactors: rec('listFactors', { data: { totp: [{ id: 'f1', friendly_name: 'Phone' }] }, error: null }),
        enroll: rec('enroll', { data: { id: 'f1', totp: { qr_code: '<svg/>', secret: 'S', uri: 'otpauth://x' } }, error: null }),
        challengeAndVerify: rec('challengeAndVerify', { data: {}, error: null }),
        unenroll: rec('unenroll', { data: {}, error: null }),
      },
    },
    functions: { invoke: async (name: string, opts: unknown) => { (calls.invoke ??= []).push({ name, ...(opts as object) }); return { data: { status: 'sent' }, error: null }; } },
    ...overrides,
  } as unknown as SupabaseClient;
  return { client: new AuthClient(supabase), calls, session };
}
const withAuth = (patch: Record<string, unknown>) => {
  const base = fake();
  const sb = (base.client as unknown as { supabase: { auth: Record<string, unknown> } }).supabase;
  Object.assign(sb.auth, patch);
  return base;
};

test('requestEmailCode lowercases the address, creates the user, and never asks for a link', async () => {
  const { client, calls } = fake();
  assert.deepEqual(await client.requestEmailCode('  Me@Example.TEST '), { ok: true, value: undefined });
  assert.deepEqual(calls.signInWithOtp[0], { email: 'me@example.test', options: { shouldCreateUser: true } });
});

test('requestEmailCode maps a rate limit to a label key', async () => {
  const { client } = withAuth({ signInWithOtp: async () => ({ error: { code: 'over_email_send_rate_limit', status: 429 } }) });
  assert.deepEqual(await client.requestEmailCode('a@b.test'), { ok: false, labelKey: 'auth.error.too_many_requests', code: 'over_email_send_rate_limit' });
});

test('verifyEmailCode returns the session; wrong and expired codes share one label', async () => {
  const good = fake();
  const res = await good.client.verifyEmailCode('A@b.test', ' 12345678 ');
  assert.equal(res.ok && res.value, good.session);
  assert.deepEqual(good.calls.verifyOtp[0], { email: 'a@b.test', token: '12345678', type: 'email' });
  const bad = withAuth({ verifyOtp: async () => ({ data: { session: null }, error: { code: 'otp_expired', status: 403 } }) });
  const r = await bad.client.verifyEmailCode('a@b.test', '00000000');
  assert.equal(!r.ok && r.labelKey, 'auth.error.code_invalid');
});

test('verifyEmailCode with no session and no error is a generic failure', async () => {
  const { client } = withAuth({ verifyOtp: async () => ({ data: { session: null }, error: null }) });
  const r = await client.verifyEmailCode('a@b.test', '1');
  assert.equal(!r.ok && r.labelKey, 'auth.error.generic');
});

test('signInWithGoogle uses the google provider with the given redirect', async () => {
  const { client, calls } = fake();
  await client.signInWithGoogle('https://app.test/cb');
  assert.deepEqual(calls.signInWithOAuth[0], { provider: 'google', options: { redirectTo: 'https://app.test/cb' } });
});

test('signOut revokes this session only and reports failures', async () => {
  const { client, calls } = fake();
  assert.equal((await client.signOut()).ok, true);
  assert.deepEqual(calls.signOut[0], { scope: 'local' });
  const bad = withAuth({ signOut: async () => ({ error: { code: 'session_not_found' } }) });
  const r = await bad.client.signOut();
  assert.equal(!r.ok && r.labelKey, 'auth.error.not_signed_in');
});

test('getSession reads the stored session and the state listener can be removed', async () => {
  const { client, session, calls } = fake();
  assert.equal(await client.getSession(), session);
  const events: string[] = [];
  const off = client.onAuthStateChange((e) => events.push(e));
  assert.deepEqual(events, ['SIGNED_IN']);
  off();
  assert.equal(calls.unsub.length, 1);
});

test('assurance level and verified factors are mapped', async () => {
  const { client } = fake();
  assert.deepEqual(await client.getAssuranceLevel(), { ok: true, value: { current: 'aal1', next: 'aal2' } });
  assert.deepEqual(await client.listVerifiedFactors(), { ok: true, value: [{ id: 'f1', friendlyName: 'Phone' }] });
});

test('TOTP enrolment, verification and removal', async () => {
  const { client, calls } = fake();
  assert.deepEqual(await client.enrolTotp('Phone'), { ok: true, value: { factorId: 'f1', qrCode: '<svg/>', secret: 'S', uri: 'otpauth://x' } });
  assert.deepEqual(calls.enroll[0], { factorType: 'totp', friendlyName: 'Phone' });
  assert.equal((await client.verifyTotp('f1', ' 123456 ')).ok, true);
  assert.deepEqual(calls.challengeAndVerify[0], { factorId: 'f1', code: '123456' });
  assert.equal((await client.removeFactor('f1')).ok, true);
  const bad = withAuth({ mfa: { challengeAndVerify: async () => ({ error: { code: 'mfa_verification_failed' } }) } });
  const r = await bad.client.verifyTotp('f1', '000000');
  assert.equal(!r.ok && r.labelKey, 'auth.error.mfa_code_invalid');
});

test('secondary-email functions: success, our own error body, and a bare status', async () => {
  const ok = fake();
  assert.deepEqual(await ok.client.requestSecondaryEmailCode('a@b.test'), { ok: true, value: 'sent' });
  assert.deepEqual(ok.calls.invoke[0], { name: 'request-email-verification', body: { email: 'a@b.test' } });
  assert.equal((await ok.client.confirmSecondaryEmail('a@b.test', ' 123456 ')).ok, true);
  assert.deepEqual(ok.calls.invoke[1], { name: 'confirm-email-verification', body: { email: 'a@b.test', code: '123456' } });

  const limited = fake({ functions: { invoke: async () => ({ data: null, error: { context: { status: 429, json: async () => ({ error: 'auth.error.too_many_requests' }) } } }) } });
  const r = await limited.client.requestSecondaryEmailCode('a@b.test');
  assert.equal(!r.ok && r.labelKey, 'auth.error.too_many_requests');

  const bare = fake({ functions: { invoke: async () => ({ data: null, error: { context: { status: 401, json: async () => { throw new Error('not json'); } } } }) } });
  const r2 = await bare.client.confirmSecondaryEmail('a@b.test', '123456');
  assert.equal(!r2.ok && r2.labelKey, 'auth.error.not_signed_in');
});

test('getStoredSession reads persisted sessions with no network call, expired or not', async () => {
  const future = Math.floor(Date.now() / 1000) + 3600;
  const past = Math.floor(Date.now() / 1000) - 60;
  const make = (expires_at: number) => JSON.stringify({ access_token: 'a', refresh_token: 'r', user: { id: 'u' }, expires_at });
  const withStorage = (value: string | null, key = 'sb-test-auth-token') => {
    const base = fake();
    const sb = (base.client as unknown as { supabase: { auth: Record<string, unknown> } }).supabase;
    sb.auth.storageKey = 'sb-test-auth-token';
    let network = 0;
    sb.auth.getSession = async () => { network++; return { data: { session: null } }; };
    return { client: new AuthClient(sb as never, { storage: { getItem: (k) => (k === key ? value : null) } }), network: () => network };
  };
  const fresh = withStorage(make(future));
  assert.equal((await fresh.client.getStoredSession())?.expired, false);
  const stale = withStorage(make(past));
  const got = await stale.client.getStoredSession();
  assert.equal(got?.expired, true);
  assert.equal(got?.session.refresh_token, 'r', 'the refresh token is kept so a later refresh can happen');
  assert.equal(stale.network(), 0, 'reading the stored session makes no auth call');
  assert.equal(await withStorage(null).client.getStoredSession(), null);
  assert.equal(await withStorage('not json').client.getStoredSession(), null, 'corrupt storage is "not signed in", not an exception');
  assert.equal(await withStorage(JSON.stringify({ access_token: 'a' })).client.getStoredSession(), null, 'incomplete sessions are ignored');
  assert.equal(await new AuthClient(fake().client as never).getStoredSession(), null, 'no storage configured');
});
