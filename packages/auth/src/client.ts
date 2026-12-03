import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { type ErrorLike, fail, ok, type Result } from './errors';

export type AssuranceLevel = 'aal1' | 'aal2';
export type AssuranceState = { current: AssuranceLevel | null; next: AssuranceLevel | null };
export type TotpEnrolment = { factorId: string; qrCode: string; secret: string; uri: string };
export type SecondaryEmailStatus = 'sent' | 'already_verified' | 'verified';

/** The same async/sync storage shape supabase-js accepts (localStorage, IndexedDB wrappers, ...). */
export type SessionStorage = { getItem(key: string): string | null | Promise<string | null> };
export type StoredSession = { session: Session; expired: boolean };

/**
 * Thin, framework-agnostic wrapper over supabase-js for sign-in, MFA and secondary-email
 * verification. The client is injected so apps and tests control it. Nothing here decides
 * access: the database does (see hints.ts).
 */
export class AuthClient {
  /**
   * `options.storage` must be the storage the supabase client persists to. It lets
   * getStoredSession() read the persisted session directly, which is what keeps an app
   * usable offline (see getStoredSession).
   */
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly options: { storage?: SessionStorage; storageKey?: string } = {},
  ) {}

  // ---- sign-in -------------------------------------------------------------------

  /** Emails a numeric one-time code. Never a magic link. Creates the account on first use. */
  async requestEmailCode(email: string): Promise<Result<void>> {
    const { error } = await this.supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
    return error ? fail(error) : ok(undefined);
  }

  async verifyEmailCode(email: string, code: string): Promise<Result<Session>> {
    const { data, error } = await this.supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    if (error) return fail(error);
    return data.session ? ok(data.session) : fail(null);
  }

  /** Starts the Google PKCE redirect flow; the browser leaves the page. */
  async signInWithGoogle(redirectTo: string): Promise<Result<void>> {
    const { error } = await this.supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    return error ? fail(error) : ok(undefined);
  }

  /** Revokes this session's refresh token and removes the stored session from the device. */
  async signOut(): Promise<Result<void>> {
    const { error } = await this.supabase.auth.signOut({ scope: 'local' });
    return error ? fail(error) : ok(undefined);
  }

  /**
   * supabase-js's own getSession(): refreshes an expired token over the network. OFFLINE
   * with an expired token it returns null even though the session is still stored, so do
   * not use it alone to decide whether someone is signed in; see getStoredSession().
   */
  async getSession(): Promise<Session | null> {
    const { data } = await this.supabase.auth.getSession();
    return data.session;
  }

  /**
   * The persisted session read straight from storage: NO network call, works offline, and
   * still returns a session whose access token has expired (`expired: true`). Apps use it
   * to start in a signed-in state while offline, make no data requests with an expired
   * token, and call getSession() once the network returns so the refresh happens then.
   */
  async getStoredSession(): Promise<StoredSession | null> {
    const storage = this.options.storage;
    if (!storage) return null;
    const key = this.options.storageKey ?? (this.supabase.auth as unknown as { storageKey?: string }).storageKey;
    if (!key) return null;
    try {
      const raw = await storage.getItem(key);
      if (!raw) return null;
      const session = JSON.parse(raw) as Session;
      if (!session?.access_token || !session.refresh_token || !session.user) return null;
      const expiresAt = typeof session.expires_at === 'number' ? session.expires_at : 0;
      return { session, expired: expiresAt * 1000 <= Date.now() };
    } catch {
      return null; // unreadable storage means "not signed in", never an exception at startup
    }
  }

  onAuthStateChange(callback: (event: string, session: Session | null) => void): () => void {
    const { data } = this.supabase.auth.onAuthStateChange((event, session) => callback(event, session));
    return () => data.subscription.unsubscribe();
  }

  // ---- MFA (TOTP) ----------------------------------------------------------------

  async getAssuranceLevel(): Promise<Result<AssuranceState>> {
    const { data, error } = await this.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) return fail(error);
    return ok({ current: data.currentLevel as AssuranceLevel | null, next: data.nextLevel as AssuranceLevel | null });
  }

  async listVerifiedFactors(): Promise<Result<{ id: string; friendlyName?: string }[]>> {
    const { data, error } = await this.supabase.auth.mfa.listFactors();
    if (error) return fail(error);
    return ok(data.totp.map((f) => ({ id: f.id, friendlyName: f.friendly_name })));
  }

  /** Step 1 of enrolment. The factor counts for nothing until a code is confirmed. */
  async enrolTotp(friendlyName?: string): Promise<Result<TotpEnrolment>> {
    const { data, error } = await this.supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName });
    if (error) return fail(error);
    return ok({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri });
  }

  /** Step 2 of enrolment, and the sign-in challenge: both are a challenge plus a code. Success yields an AAL2 session. */
  async verifyTotp(factorId: string, code: string): Promise<Result<void>> {
    const { error } = await this.supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    return error ? fail(error) : ok(undefined);
  }

  /** Auth only allows this from an AAL2 session. */
  async removeFactor(factorId: string): Promise<Result<void>> {
    const { error } = await this.supabase.auth.mfa.unenroll({ factorId });
    return error ? fail(error) : ok(undefined);
  }

  // ---- additional email addresses -------------------------------------------------

  /** Sends a code to an unverified address already added to the account (via user_emails). */
  requestSecondaryEmailCode(email: string): Promise<Result<SecondaryEmailStatus>> {
    return this.callFunction('request-email-verification', { email });
  }

  confirmSecondaryEmail(email: string, code: string): Promise<Result<SecondaryEmailStatus>> {
    return this.callFunction('confirm-email-verification', { email, code: code.trim() });
  }

  private async callFunction(name: string, body: Record<string, string>): Promise<Result<SecondaryEmailStatus>> {
    const { data, error } = await this.supabase.functions.invoke(name, { body });
    if (error) {
      // FunctionsHttpError carries the Response; our functions answer { error: 'auth.error.…' }.
      const context = (error as { context?: Response }).context;
      const parsed: ErrorLike = await context?.json?.().catch(() => null);
      return fail(parsed ?? { status: context?.status });
    }
    const status = (data as { status?: SecondaryEmailStatus } | null)?.status;
    return status ? ok(status) : fail(null);
  }
}
