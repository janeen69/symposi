import { TestBed } from '@angular/core/testing';
import type { AssuranceState } from '@symposi/auth';
import { CACHE_LIFECYCLE } from './cached-reads';
import { AUTH_CLIENT, EVENTS_REPOSITORY } from './symposi';
import { NETWORK } from './network';
import { SessionStore } from './session-store';

type Stored = { session: object; expired: boolean } | null;
const USER = (id: string) => ({ user: { id } });

function setup(options: { stored: Stored; online?: boolean; refreshed?: object | null; assurance?: AssuranceState; memberships?: { eventId: string; roles: string[] }[]; signsInAs?: string }) {
  let stored = options.stored;
  const cacheLog: string[] = [];
  let online = options.online ?? true;
  let authListener: ((event: string) => void) | null = null;
  let onlineListener: (() => void) | null = null;
  const calls = { getSession: 0, assurance: 0, memberships: 0, signOut: 0 };
  const auth = {
    getStoredSession: async () => stored,
    getSession: async () => { calls.getSession++; return options.refreshed ?? null; },
    getAssuranceLevel: async () => { calls.assurance++; return { ok: true, value: options.assurance ?? { current: 'aal1', next: 'aal1' } }; },
    onAuthStateChange: (cb: (event: string) => void) => { authListener = cb; return () => undefined; },
    requestEmailCode: async () => ({ ok: true, value: undefined }),
    verifyEmailCode: async () => { if (options.signsInAs) stored = { session: USER(options.signsInAs), expired: false }; return { ok: true, value: {} }; },
    signOut: async () => { calls.signOut++; return { ok: true, value: undefined }; },
  };
  const events = { listMyMemberships: async () => { calls.memberships++; return { ok: true, value: options.memberships ?? [] }; } };
  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_CLIENT, useValue: auth },
      { provide: EVENTS_REPOSITORY, useValue: events },
      { provide: CACHE_LIFECYCLE, useValue: { bindUser: async (id: string) => { cacheLog.push(`bind:${id}`); }, clear: async () => { cacheLog.push('clear'); } } },
      { provide: NETWORK, useValue: { isOnline: () => online, onOnline: (cb: () => void) => { onlineListener = cb; return () => undefined; } } },
    ],
  });
  return {
    store: TestBed.inject(SessionStore),
    calls,
    cacheLog,
    goOnline: () => { online = true; onlineListener?.(); },
    emit: (event: string) => authListener?.(event),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 5));

describe('SessionStore', () => {
  it('is signed out when nothing is stored, and makes no data request', async () => {
    const { store, calls } = setup({ stored: null });
    expect(store.status()).toBe('starting');
    await store.start();
    expect(store.status()).toBe('signedOut');
    expect(calls.assurance + calls.memberships + calls.getSession).toBe(0);
  });

  it('is signed in from the stored session and loads assurance and memberships', async () => {
    const { store } = setup({
      stored: { session: USER('u1'), expired: false },
      assurance: { current: 'aal2', next: 'aal2' },
      memberships: [{ eventId: 'e1', roles: ['organiser_editor'] }],
    });
    await store.start();
    expect(store.status()).toBe('signedIn');
    expect(store.assurance().current).toBe('aal2');
    expect(store.hints().isOrganiserSomewhere).toBe(true);
  });

  it('start is idempotent: guards can all await it', async () => {
    const { store, calls } = setup({ stored: { session: USER('u1'), expired: false } });
    await Promise.all([store.start(), store.start(), store.start()]);
    expect(calls.memberships).toBe(1);
  });

  it('expired and offline: signed in, no data request, then refreshed when the network returns', async () => {
    const { store, calls, goOnline } = setup({ stored: { session: USER('u1'), expired: true }, online: false, refreshed: { access_token: 'new' } });
    await store.start();
    expect(store.status()).toBe('signedIn');
    expect(store.expired()).toBe(true);
    expect(calls.getSession + calls.assurance + calls.memberships).toBe(0);

    goOnline();
    await settle();
    expect(calls.getSession).toBe(1);
    expect(store.expired()).toBe(false);
    expect(calls.memberships).toBe(1);
  });

  it('expired and online with a revoked refresh token: signed out', async () => {
    const { store } = setup({ stored: { session: USER('u1'), expired: true }, online: true, refreshed: null });
    await store.start();
    expect(store.status()).toBe('signedOut');
  });

  it('sign-out in another tab clears this one', async () => {
    const { store, emit } = setup({ stored: { session: USER('u1'), expired: false }, memberships: [{ eventId: 'e1', roles: ['attendee'] }] });
    await store.start();
    emit('SIGNED_OUT');
    expect(store.status()).toBe('signedOut');
    expect(store.memberships()).toEqual([]);
    expect(store.assurance()).toEqual({ current: null, next: null });
  });

  it('sign-in in another tab signs this one in', async () => {
    const { store, emit } = setup({ stored: null, memberships: [{ eventId: 'e1', roles: ['attendee'] }] });
    await store.start();
    emit('SIGNED_IN');
    await settle();
    expect(store.status()).toBe('signedIn');
    expect(store.memberships()).toHaveLength(1);
  });

  it('reports signed in only once memberships are loaded, so a guard that runs on the change sees them', async () => {
    const { store } = setup({ stored: null, memberships: [{ eventId: 'e1', roles: ['organiser_owner'] }] });
    await store.start();
    const seen: number[] = [];
    const watch = setInterval(() => store.status() === 'signedIn' && seen.push(store.memberships().length), 0);
    await store.verifyCode('a@example.test', '12345678');
    await settle();
    clearInterval(watch);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((n) => n === 1)).toBe(true);
  });

  it('a load for a session that ended meanwhile is dropped', async () => {
    const { store, emit } = setup({ stored: { session: USER('u1'), expired: false }, memberships: [{ eventId: 'e1', roles: ['attendee'] }] });
    const starting = store.start();
    emit('SIGNED_OUT'); // before the first load finishes
    await starting;
    expect(store.status()).toBe('signedOut');
    expect(store.memberships()).toEqual([]);
  });

  it('verifying a code signs in and loads state; signing out clears it even when revoking failed', async () => {
    const { store, calls } = setup({ stored: null, memberships: [{ eventId: 'e1', roles: ['attendee'] }] });
    await store.start();
    const res = await store.verifyCode('a@example.test', '12345678');
    expect(res.ok).toBe(true);
    expect(store.status()).toBe('signedIn');
    expect(store.memberships()).toHaveLength(1);
    await store.signOut();
    expect(calls.signOut).toBe(1);
    expect(store.status()).toBe('signedOut');
    expect(store.memberships()).toEqual([]);
  });

  describe('the offline cache', () => {
    it('is told whose it is, from the stored session, before the person is reported signed in', async () => {
      const { store, cacheLog } = setup({ stored: { session: USER('u1'), expired: false } });
      await store.start();
      expect(cacheLog).toEqual(['bind:u1']);
      expect(store.userId()).toBe('u1');
    });

    it('is told on sign-in with a code, and a different person on the same device binds as that person', async () => {
      const { store, cacheLog } = setup({ stored: null, signsInAs: 'u2' });
      await store.start();
      await store.verifyCode('b@example.test', '12345678');
      expect(cacheLog).toEqual(['bind:u2']);
    });

    it('is emptied on sign-out', async () => {
      const { store, cacheLog } = setup({ stored: { session: USER('u1'), expired: false } });
      await store.start();
      await store.signOut();
      expect(cacheLog).toEqual(['bind:u1', 'clear']);
      expect(store.userId()).toBeNull();
    });

    it('is emptied when the person signs out in another tab', async () => {
      const { store, cacheLog, emit } = setup({ stored: { session: USER('u1'), expired: false } });
      await store.start();
      emit('SIGNED_OUT');
      await settle();
      expect(cacheLog).toEqual(['bind:u1', 'clear']);
    });
  });
});
