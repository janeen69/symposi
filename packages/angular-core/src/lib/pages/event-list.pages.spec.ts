import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, RedirectCommand, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { EVENT_LIST_STATUSES } from '../active-event';
import { CACHED_READS } from '../cached-reads';
import type { CachedResult, Live } from '@symposi/domain';
import { eventListResolver, type EventListData } from '../event-list';
import { NETWORK } from '../network';
import { SessionStore } from '../session-store';
import { SHELL_OPTIONS } from '../shell-options';
import { EVENTS_REPOSITORY } from '../symposi';
import { EventChooserPage, EventListPage } from './event-list.pages';

const ev = (id: string, slug: string, org = 'o1') => ({ id, organisationId: org, slug, name: 'Event ' + id, status: 'live' as const, startDate: '2027-05-01', endDate: '2027-05-02', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
type Ev = ReturnType<typeof ev>;

let onlineCallback: (() => void) | null = null;

function setup(options: { showRefresh?: boolean; refreshReads?: Partial<import('../cached-reads').CachedReads>;  events?: Ev[]; expired?: boolean; online?: boolean; autoOpen?: boolean; statuses?: string[]; query?: Record<string, string>; data?: EventListData; route?: object } = {}) {
  const expired = signal(options.expired ?? false);
  let online = options.online ?? true;
  let failReads = false;
  const listMine = vi.fn(async () => (failReads ? { ok: false, labelKey: 'shell.error.generic' } : { ok: true, value: options.events ?? [] }));
  const findBySlug = vi.fn(async (slug: string) => ({ ok: true, value: (options.events ?? []).filter((e) => e.slug === slug) }));
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: options.route ?? { snapshot: { queryParamMap: convertToParamMap(options.query ?? {}), data: { events: options.data } } } },
      { provide: SessionStore, useValue: { start: async () => undefined, expired } },
      { provide: EVENTS_REPOSITORY, useValue: { listMine, findBySlug } },
      { provide: NETWORK, useValue: { isOnline: () => online, onOnline: (cb: () => void) => { onlineCallback = cb; return () => undefined; } } },
      { provide: SHELL_OPTIONS, useValue: { autoOpenSingleEvent: options.autoOpen ?? false, showRefresh: options.showRefresh ?? false } },
      ...(options.refreshReads ? [{ provide: CACHED_READS, useValue: options.refreshReads }] : []),
      { provide: EVENT_LIST_STATUSES, useValue: options.statuses },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return {
    expired, listMine, findBySlug, navigate,
    goOffline: () => { online = false; failReads = true; },
    goOnline: () => { online = true; failReads = false; onlineCallback?.(); },
  };
}

const settle = () => new Promise((r) => setTimeout(r, 5));
const names = (host: HTMLElement) => [...host.querySelectorAll('[data-testid="event-name"]')].map((e) => e.textContent);

describe('eventListResolver', () => {
  const resolve = (state?: Record<string, unknown>) => {
    if (state) vi.spyOn(TestBed.inject(Router), 'getCurrentNavigation').mockReturnValue({ extras: { state } } as never);
    return TestBed.runInInjectionContext(() => eventListResolver({} as never, {} as never));
  };

  it('returns the list, with the status filter', async () => {
    const { listMine } = setup({ events: [ev('a', 'a'), ev('b', 'b')], statuses: ['published', 'live'], autoOpen: true });
    const result = (await resolve()) as EventListData;
    expect(result.kind === 'list' && result.events.length).toBe(2);
    expect(listMine).toHaveBeenCalledWith({ statuses: ['published', 'live'] });
  });

  it('attendees with exactly one event are redirected to it before any page exists', async () => {
    setup({ events: [ev('a', 'spring')], autoOpen: true });
    const result = (await resolve()) as RedirectCommand;
    expect(result).toBeInstanceOf(RedirectCommand);
    expect(TestBed.inject(Router).serializeUrl(result.redirectTo)).toBe('/e/spring');
  });

  it('…unless they just chose to switch event', async () => {
    setup({ events: [ev('a', 'spring')], autoOpen: true });
    expect(((await resolve({ switching: true })) as EventListData).kind).toBe('list');
  });

  it('organisers with one event still get the list', async () => {
    setup({ events: [ev('a', 'spring')], autoOpen: false });
    expect(((await resolve()) as EventListData).kind).toBe('list');
  });

  it('two events with one slug are opened with their organisation', async () => {
    setup({ events: [ev('a', 'spring', 'o1'), ev('b', 'spring', 'o2')], autoOpen: true });
    const result = (await resolve()) as EventListData;
    expect(result.kind).toBe('list'); // two events: no redirect
  });

  it('makes no request while expired and offline', async () => {
    const { listMine } = setup({ events: [ev('a', 'a')], expired: true, online: false, autoOpen: true });
    expect(await resolve()).toEqual({ kind: 'offline' });
    expect(listMine).not.toHaveBeenCalled();
  });

  it('a failed read offline is offline, online is an error', async () => {
    const offline = setup({ events: [ev('a', 'a')] });
    offline.goOffline();
    expect(await resolve()).toEqual({ kind: 'offline' });
    TestBed.resetTestingModule();
    const online = setup({ events: [] });
    online.listMine.mockResolvedValueOnce({ ok: false, labelKey: 'shell.error.generic' } as never);
    expect(await resolve()).toEqual({ kind: 'error' });
  });
});

describe('EventListPage', () => {
  it('takes the resolver’s data again when Ionic re-enters the same instance (it keeps pages it has left)', async () => {
    const route = { snapshot: { queryParamMap: convertToParamMap({}), data: { events: { kind: 'list', events: [ev('a', 'a')] } as EventListData } } };
    setup({ route });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    expect(names(fixture.nativeElement)).toEqual(['Event a']);
    route.snapshot.data.events = { kind: 'list', events: [ev('b', 'b'), ev('c', 'c')] }; // the next visit's resolver result
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
    expect(names(fixture.nativeElement)).toEqual(['Event b', 'Event c']);
  });

  it('starts from the data the resolver loaded', async () => {
    const { listMine } = setup({ data: { kind: 'list', events: [ev('a', 'a'), ev('b', 'b')] } });
    const fixture = TestBed.createComponent(EventListPage);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(names(fixture.nativeElement)).toEqual(['Event a', 'Event b']);
    expect(listMine).not.toHaveBeenCalled();
  });

  it('two events with one slug are opened with their organisation, so the right one loads', async () => {
    const { navigate } = setup({ data: { kind: 'list', events: [ev('a', 'spring', 'o1'), ev('b', 'spring', 'o2')] } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    ((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="open-event"]')[1] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/e/spring?org=o2');
  });

  it('expired and offline: shows the offline message, makes no request, then loads once the session is refreshed', async () => {
    const { listMine, expired, goOnline } = setup({ events: [ev('a', 'a'), ev('b', 'b')], expired: true, online: false, data: { kind: 'offline' } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(listMine).not.toHaveBeenCalled();
    expect(host.querySelector('[data-testid="offline"]')).not.toBeNull();

    goOnline();
    expired.set(false); // the session store refreshed the session after the network returned
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    expect(listMine).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="offline"]')).toBeNull();
    expect(names(host).length).toBe(2);
  });

  it('a valid token but no network: shows the offline message, and reloads when the device is back online', async () => {
    const { listMine, goOnline } = setup({ events: [ev('a', 'a'), ev('b', 'b')], data: { kind: 'offline' } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="offline"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="empty"]')).toBeNull();
    goOnline();
    await settle();
    fixture.detectChanges();
    expect(listMine).toHaveBeenCalledTimes(1);
    expect(names(host).length).toBe(2);
  });

  it('shows the empty state when there are no events', async () => {
    setup({ data: { kind: 'list', events: [] } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="empty"]')).not.toBeNull();
  });
});

describe('EventChooserPage', () => {
  it('lists the events that share the slug and opens the chosen one by organisation', async () => {
    const { navigate, findBySlug } = setup({ events: [ev('a', 'spring', 'o1'), ev('b', 'spring', 'o2'), ev('c', 'other')], query: { slug: 'spring' } });
    const fixture = TestBed.createComponent(EventChooserPage);
    await fixture.componentInstance.ionViewWillEnter(); // what Ionic calls each time the page is entered
    fixture.detectChanges();
    expect(findBySlug).toHaveBeenCalledWith('spring', undefined);
    expect(names(fixture.nativeElement).length).toBe(2);
    ((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="open-event"]')[0] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/e/spring?org=o1', { replaceUrl: true });
  });
});

describe('EventListPage with the cache', () => {
  const base = (over: Partial<CachedResult<Ev>> = {}): CachedResult<Ev> => ({ data: [ev('a', 'a')], refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null, ...over });

  function liveOf(initial: CachedResult<Ev>) {
    let value = initial;
    const listeners = new Set<(v: CachedResult<Ev>) => void>();
    const live: Live<Ev> = { get: () => value, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), done: async () => value };
    return { live, push: (v: CachedResult<Ev>) => { value = v; listeners.forEach((l) => l(v)); } };
  }

  it('shows stored events at once with the loading bar, then the fresh events when the refresh lands', async () => {
    const { live, push } = liveOf(base({ refreshing: true }));
    setup({ showRefresh: true, data: { kind: 'list', events: [ev('a', 'a')], live } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(names(host)).toEqual(['Event a']);
    expect(host.querySelector('[data-testid="refreshing"]')).not.toBeNull();

    push(base({ data: [ev('a', 'a'), ev('b', 'b')], lastRefreshedAt: 2 }));
    fixture.detectChanges();
    expect(names(host)).toEqual(['Event a', 'Event b']);
    expect(host.querySelector('[data-testid="refreshing"]')).toBeNull();
    expect(host.querySelector('[data-testid="refresh-updated"]')).not.toBeNull();
  });

  it('the refresh button asks the cache, and is disabled inside the minimum interval', async () => {
    const { live } = liveOf(base());
    const refreshMyEvents = vi.fn(async () => base({ data: [ev('z', 'z')], nextRefreshAllowedAt: Date.now() + 30_000 }));
    setup({ showRefresh: true, data: { kind: 'list', events: [ev('a', 'a')], live }, refreshReads: { refreshMyEvents } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const button = () => host.querySelector('[data-testid="refresh-button"]') as HTMLElement & { disabled: boolean };
    expect(button().disabled).toBe(false);
    button().click();
    await settle();
    fixture.detectChanges();
    expect(refreshMyEvents).toHaveBeenCalledTimes(1);
    expect(names(host)).toEqual(['Event z']);
    expect(button().disabled).toBe(true);
  });

  it('offline with stored events: the list shows with the stale notice, not the offline page', async () => {
    const { live } = liveOf(base({ offline: true }));
    setup({ showRefresh: true, data: { kind: 'list', events: [ev('a', 'a')], live } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(names(host)).toEqual(['Event a']);
    expect(host.querySelector('[data-testid="refresh-offline"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="offline"]')).toBeNull();
  });

  it('without showRefresh (manage) there is no indicator or button', async () => {
    setup({ data: { kind: 'list', events: [ev('a', 'a')] } });
    const fixture = TestBed.createComponent(EventListPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="refresh-button"]')).toBeNull();
  });
});
