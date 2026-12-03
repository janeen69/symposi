import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type { SupabaseClient };

/** The storage shape supabase-js persists the session to (localStorage in a browser). */
export type SessionStorageLike = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
};

export type SupabaseConfig = {
  url: string;
  /** The public anon (publishable) key. Never the service key: that is only ever used inside supabase/functions. */
  anonKey: string;
  storage?: SessionStorageLike;
};

/**
 * The one place a Supabase client is created for the apps. Apps are not allowed to import
 * `@supabase/*` (module-boundary lint rule): they get a client from here, so every query goes
 * through RLS and through the repositories in this package.
 *
 * PKCE flow, session persisted and refreshed, and OAuth return handled by detectSessionInUrl.
 */
export function createSupabaseClient(config: SupabaseConfig): SupabaseClient {
  if (!config.url || !config.anonKey) {
    throw new Error('Supabase url and anon key are required. For local development run `npm run env:local` (it needs `npx supabase start`).');
  }
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storage: config.storage },
  });
}
