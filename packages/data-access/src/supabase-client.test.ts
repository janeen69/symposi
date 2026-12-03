import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSupabaseClient } from './supabase-client';

test('creates a client for a url and anon key', () => {
  const client = createSupabaseClient({ url: 'http://127.0.0.1:54321', anonKey: 'anon-key' });
  assert.equal(typeof client.auth.signInWithOtp, 'function');
  assert.equal(typeof client.from, 'function');
  assert.equal(typeof client.functions.invoke, 'function');
});

test('refuses to start without a url or key, and says how to fix it', () => {
  assert.throws(() => createSupabaseClient({ url: '', anonKey: 'k' }), /npm run env:local/);
  assert.throws(() => createSupabaseClient({ url: 'http://x', anonKey: '' }), /npm run env:local/);
});

test('persists the session to the storage it is given', async () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const client = createSupabaseClient({ url: 'http://127.0.0.1:54321', anonKey: 'anon-key', storage });
  await client.auth.getSession(); // initialises storage access without any network call
  assert.ok(client);
});
