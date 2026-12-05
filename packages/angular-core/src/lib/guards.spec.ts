import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, convertToParamMap, provideRouter, RedirectCommand } from '@angular/router';
import { signal } from '@angular/core';
import { requireOrganiserAal2, requireSession } from './guards';
import { ActiveEventStore, EVENT_LIST_STATUSES, eventResolver, type EventResolution } from './active-event';
import { NETWORK } from './network';
import { SessionStore } from './session-store';
import { EVENTS_REPOSITORY, LABELS_REPOSITORY } from './symposi';

type FakeSession = { start: () => Promise<void>; status: ReturnType<typeof signal>; expired: ReturnType<typeof signal>; assurance: ReturnType<typeof signal>; hints: () => { isOrganiserSomewhere: boolean } };

function fakeSession(over: { status?: string; organiser?: boolean; assurance?: { current: string | null; next: string | null }; expired?: boolean } = {}): FakeSession {
  return {
    start: async () => undefined,
    status: signal(over.status ?? 'signedIn'),
    expired: signal(over.expired ?? false),
    assurance: signal(over.assurance ?? { current: 'aal1', next: 'aal1' }),
    hints: () => ({ isOrganiserSomewhere: over.organiser ?? false }),
  };
}

const state = (url: string) => ({ url }) as RouterStateSnapshot;
const route = (slug: string | null, org: string | null = null) =>
  ({ paramMap: convertToParamMap(slug ? { slug } : {}), queryParamMap: convertToParamMap(org ? { org } : {}) }) as unknown as ActivatedRouteSnapshot;

function run<T>(fn: () => T): T { return TestBed.runInInjectionContext(fn); }
const asUrl = (r: unknown) => TestBed.inject(Router).serializeUrl(r as UrlTree);

describe('requireSession', () => {
  it('lets a signed-in person through', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionStore, useValue: fakeSession() }] });
    expect(await run(() => requireSession(route(null), state('/e/x')))).toBe(true);
  });

  it('sends a signed-out person to sign-in with the path they wanted', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionStore, useValue: fakeSession({ status: 'signedOut' }) }] });
    const result = await run(() => requireSession(route(null), state('/e/spring-summit?org=1')));
    expect(asUrl(result)).toBe('/sign-in?returnTo=%2Fe%2Fspring-summit%3Forg%3D1');
  });
});

describe('requireOrganiserAal2', () => {
  const guard = async (session: FakeSession) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SessionStore, useValue: session }] });
    return run(() => requireOrganiserAal2(route(null), state('/')));
  };

  it('signed out goes to sign-in', async () => {
    expect(asUrl(await guard(fakeSession({ status: 'signedOut' })))).toContain('/sign-in');
  });

  it('a person with no organiser role sees the no-access page', async () => {
    expect(asUrl(await guard(fakeSession({ organiser: false })))).toBe('/no-access');
  });

  it('an organiser with a verified factor at AAL1 goes to the challenge', async () => {
    expect(asUrl(await guard(fakeSession({ organiser: true, assurance: { current: 'aal1', next: 'aal2' } })))).toBe('/mfa/challenge?returnTo=%2F');
  });

  it('an organiser with no factor goes to enrolment', async () => {
    expect(asUrl(await guard(fakeSession({ organiser: true, assurance: { current: 'aal1', next: 'aal1' } })))).toBe('/mfa/enrol?returnTo=%2F');
  });

  it('an organiser at AAL2 is let through', async () => {
    expect(await guard(fakeSession({ organiser: true, assurance: { current: 'aal2', next: 'aal2' } }))).toBe(true);
  });
});

describe('eventResolver', () => {
  const ev = (id: string, org: string) => ({ id, organisationId: org, slug: 'spring', name: 'Spring ' + id, status: 'live', startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });

  function setup(found: { ok: boolean; value?: unknown[] }, options: { session?: FakeSession; online?: boolean; statuses?: string[]; labels?: { ok: boolean; value?: unknown[] } } = {}) {
    const findBySlug = vi.fn(async () => found);
    const listOverrides = vi.fn(async () => options.labels ?? { ok: true, value: [] });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionStore, useValue: options.session ?? fakeSession() },
        { provide: EVENTS_REPOSITORY, useValue: { findBySlug } },
        { provide: LABELS_REPOSITORY, useValue: { listOverrides } },
        { provide: NETWORK, useValue: { isOnline: () => options.online ?? true, onOnline: () => () => undefined } },
        { provide: EVENT_LIST_STATUSES, useValue: options.statuses },
      ],
    });
    return { findBySlug, listOverrides, store: TestBed.inject(ActiveEventStore) };
  }
  const resolve = (slug: string | null, org: string | null = null) => run(() => eventResolver(route(slug, org), state('/')));

  it('finds one event and loads its labels', async () => {
    const { store, listOverrides } = setup({ ok: true, value: [ev('a', 'o1')] }, { labels: { ok: true, value: [{ eventId: 'a', key: 'shell.signout', value: 'Leave' }] } });
    const result = (await resolve('spring')) as EventResolution;
    expect(result.kind).toBe('found');
    expect(listOverrides).toHaveBeenCalledWith('a');
    expect(store.labels()?.t('shell.signout')).toBe('Leave');
    expect(store.event()?.id).toBe('a');
  });

  it('uses default wording when overrides cannot be loaded', async () => {
    const { store } = setup({ ok: true, value: [ev('a', 'o1')] }, { labels: { ok: false } });
    await resolve('spring');
    expect(store.labels()?.t('shell.signout')).toBe('Sign out');
  });

  it('an unknown slug and an unreadable one give the same not-found result', async () => {
    const { store } = setup({ ok: true, value: [] });
    expect(await resolve('nope')).toEqual({ kind: 'notFound' });
    expect(store.event()).toBeNull();
    expect(await resolve(null)).toEqual({ kind: 'notFound' });
  });

  it('two events with one slug go to the chooser, unless ?org= picks one', async () => {
    const rows = [ev('a', 'o1'), ev('b', 'o2')];
    setup({ ok: true, value: rows });
    const redirect = (await resolve('spring')) as RedirectCommand;
    expect(redirect).toBeInstanceOf(RedirectCommand);
    expect(asUrl(redirect.redirectTo)).toBe('/choose-event?slug=spring');
    const picked = (await resolve('spring', 'o2')) as EventResolution;
    expect(picked.kind === 'found' && picked.event.id).toBe('b');
    expect(await resolve('spring', 'o3')).toEqual({ kind: 'notFound' });
  });

  it('a failed read is an error state, not not-found', async () => {
    setup({ ok: false });
    expect(await resolve('spring')).toEqual({ kind: 'error' });
  });

  it('makes no request while the session is expired and the device is offline', async () => {
    const { findBySlug } = setup({ ok: true, value: [] }, { session: fakeSession({ expired: true }), online: false });
    expect(await resolve('spring')).toEqual({ kind: 'offline' });
    expect(findBySlug).not.toHaveBeenCalled();
  });

  it('passes the status filter to the repository', async () => {
    const { findBySlug } = setup({ ok: true, value: [] }, { statuses: ['published', 'live'] });
    await resolve('spring');
    expect(findBySlug).toHaveBeenCalledWith('spring', { statuses: ['published', 'live'] });
  });

  it('switching from A to B empties the store first, so nothing of A remains while B loads', async () => {
    const { store, findBySlug } = setup({ ok: true, value: [ev('a', 'o1')] });
    await resolve('spring');
    expect(store.event()?.id).toBe('a');
    let seenDuringLoad: unknown = 'unset';
    findBySlug.mockImplementationOnce(async () => {
      seenDuringLoad = store.event();
      return { ok: true, value: [ev('b', 'o1')] };
    });
    await resolve('other');
    expect(seenDuringLoad).toBeNull();
    expect(store.event()?.id).toBe('b');
  });
});
