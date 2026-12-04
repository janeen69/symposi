import { Injectable, computed, inject, signal } from '@angular/core';
import { roleHints, type AssuranceState } from '@symposi/auth';
import type { MyMembership } from '@symposi/data-access';
import { AUTH_CLIENT, EVENTS_REPOSITORY } from './symposi';
import { CACHE_LIFECYCLE } from './cached-reads';
import { NETWORK } from './network';

export type SessionStatus = 'starting' | 'signedOut' | 'signedIn';

const NO_ASSURANCE: AssuranceState = { current: null, next: null };
// Auth events after which the assurance level or the memberships may have changed.
const REFRESH_EVENTS = new Set(['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'MFA_CHALLENGE_VERIFIED']);

/**
 * What the app knows about the signed-in person, as signals. DISPLAY ONLY: guards and screens use
 * it to choose what to show; the database decides every request.
 *
 * Start-up reads the stored session with no network call, so the app opens offline while signed
 * in. While the stored access token is expired and the device is offline it makes no data request,
 * and it refreshes the session when the network returns.
 */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly auth = inject(AUTH_CLIENT);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly network = inject(NETWORK);
  private readonly cache = inject(CACHE_LIFECYCLE);

  readonly status = signal<SessionStatus>('starting');
  /** Whose session this is (display and cache ownership only). */
  readonly userId = signal<string | null>(null);
  /** Signed in from the stored session, but the access token has expired and could not be refreshed yet. */
  readonly expired = signal(false);
  readonly assurance = signal<AssuranceState>(NO_ASSURANCE);
  readonly memberships = signal<MyMembership[]>([]);
  readonly hints = computed(() => roleHints(this.memberships().map((m) => ({ event_id: m.eventId, roles: m.roles }))));

  private starting: Promise<void> | null = null;
  private loading: Promise<void> | null = null;
  // Bumped when the session ends, so a load that was in flight for the old session is dropped.
  private generation = 0;

  /** Reads the stored session once. Safe to call from every guard: later calls return the same promise. */
  start(): Promise<void> {
    return (this.starting ??= this.begin());
  }

  async requestCode(email: string) {
    return this.auth.requestEmailCode(email);
  }

  async verifyCode(email: string, code: string) {
    const result = await this.auth.verifyEmailCode(email, code);
    if (result.ok) await this.signedIn();
    return result;
  }

  signInWithGoogle(redirectTo: string) {
    return this.auth.signInWithGoogle(redirectTo);
  }

  enrolTotp() {
    return this.auth.enrolTotp();
  }

  async verifyTotp(factorId: string, code: string) {
    const result = await this.auth.verifyTotp(factorId, code);
    if (result.ok) await this.loadDerived();
    return result;
  }

  /** The sign-in challenge: verifies the code against the person's verified authenticator factor. */
  async verifyChallenge(code: string) {
    const factors = await this.auth.listVerifiedFactors();
    if (!factors.ok) return factors;
    const factor = factors.value[0];
    if (!factor) return { ok: false as const, labelKey: 'auth.error.mfa_code_invalid' as const };
    return this.verifyTotp(factor.id, code);
  }

  /** Ends the session. The local state is cleared even when revoking the token failed (offline). */
  async signOut() {
    const result = await this.auth.signOut();
    await this.clear();
    return result;
  }

  private async begin(): Promise<void> {
    const generation = this.generation;
    this.auth.onAuthStateChange((event) => this.onAuthEvent(event));
    this.network.onOnline(() => void this.recover());
    const stored = await this.auth.getStoredSession();
    if (generation !== this.generation) return; // the session ended while we were reading it
    if (!stored) {
      this.status.set('signedOut');
      return;
    }
    // The cache learns whose it is (and empties itself if it was someone else's) before anything can read it.
    await this.bindCache(stored.session.user.id);
    if (generation !== this.generation) return;
    this.status.set('signedIn');
    this.expired.set(stored.expired);
    if (stored.expired) {
      if (this.network.isOnline()) await this.recover();
      return;
    }
    await this.loadDerived();
  }

  /** The network is back: refresh an expired session, or learn that it can no longer be refreshed. */
  private async recover(): Promise<void> {
    if (this.status() !== 'signedIn' || !this.expired()) return;
    const session = await this.auth.getSession();
    if (session) {
      this.expired.set(false);
      await this.loadDerived();
    } else if (this.network.isOnline()) {
      void this.clear();
    }
  }

  /** Loads the person's assurance level and memberships first, then reports them signed in: guards that run on the change must see them. */
  private async signedIn(): Promise<void> {
    const stored = await this.auth.getStoredSession();
    if (stored) await this.bindCache(stored.session.user.id);
    this.expired.set(false);
    await this.loadDerived();
    this.status.set('signedIn');
  }

  private onAuthEvent(event: string): void {
    if (event === 'SIGNED_OUT') {
      void this.clear();
    } else if (REFRESH_EVENTS.has(event)) {
      // Never call back into Auth from inside its own listener; do it on the next turn.
      setTimeout(() => {
        if (this.status() === 'signedOut' && event === 'SIGNED_IN') void this.signedIn();
        else if (this.status() === 'signedIn') void this.loadDerived();
      }, 0);
    }
  }

  private loadDerived(): Promise<void> {
    return (this.loading ??= this.fetchDerived().finally(() => (this.loading = null)));
  }

  private async fetchDerived(): Promise<void> {
    if (this.expired() && !this.network.isOnline()) return; // no data requests with an expired token
    const generation = this.generation;
    const [assurance, memberships] = await Promise.all([this.auth.getAssuranceLevel(), this.events.listMyMemberships()]);
    if (generation !== this.generation) return; // signed out while the requests were in flight
    if (assurance.ok) this.assurance.set(assurance.value);
    if (memberships.ok) this.memberships.set(memberships.value);
  }

  private async bindCache(userId: string): Promise<void> {
    this.userId.set(userId);
    await this.cache.bindUser(userId);
  }

  /** Ends the local session and empties the cache: nothing one person read stays on the device for the next. */
  private clear(): Promise<void> {
    this.generation++;
    this.status.set('signedOut');
    this.expired.set(false);
    this.userId.set(null);
    this.assurance.set(NO_ASSURANCE);
    this.memberships.set([]);
    return this.cache.clear().catch(() => undefined);
  }
}
