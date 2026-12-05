import { TestBed } from '@angular/core/testing';
import { Router, convertToParamMap, provideRouter } from '@angular/router';
import { RedirectCommand } from '@angular/router';
import type { EventSummary } from '@symposi/data-access';
import type { CachedResult, Live } from '@symposi/domain';
import { ActiveEventStore, EVENT_LIST_STATUSES, eventResolver } from './active-event';
import { CACHED_READS, CACHE_LIFECYCLE, combineContent, mergeContent, staticLive, type CachedReads, type EventsBySlug } from './cached-reads';
import { eventListResolver, type EventListData } from './event-list';
import { NETWORK } from './network';
import { SessionStore } from './session-store';
import { SHELL_OPTIONS } from './shell-options';
import { CONTENT_REPOSITORY, EVENTS_REPOSITORY, LABELS_REPOSITORY } from './symposi';

const ev = (id: string, slug: string, org = 'o1'): EventSummary => ({ id, organisationId: org, slug, name: 'Event ' + id, status: 'live', startDate: '2027-05-01', endDate: '2027-05-02', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const result = (over: Partial<CachedResult<EventSummary>> = {}): CachedResult<EventSummary> => ({ data: [], refreshing: false, lastRefreshedAt: null, error: null, offline: false, nextRefreshAllowedAt: null, ...over });

/** A live result the test can move: the cached rows first, the fresh ones when `land()` is called. */
function movingLive(initial: CachedResult<EventSummary>, landed: CachedResult<EventSummary>) {
  let value = initial;
  const listeners = new Set<(v: CachedResult<EventSummary>) => void>();
  let finish!: () => void;
  const done = new Promise<CachedResult<EventSummary>>((resolve) => { finish = () => { value = landed; listeners.forEach((l) => l(value)); resolve(value); }; });
  const live: Live<EventSummary> = { get: () => value, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), done: () => (value.refreshing ? done : Promise.resolve(value)) };
  return { live, land: finish };
}

function setup(reads: Partial<CachedReads>, options: { online?: boolean; autoOpen?: boolean } = {}) {
  const repoCalls = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionStore, useValue: { start: async () => undefined, expired: () => false } },
      { provide: NETWORK, useValue: { isOnline: () => options.online ?? true, onOnline: () => () => undefined } },
      { provide: SHELL_OPTIONS, useValue: { autoOpenSingleEvent: options.autoOpen ?? false } },
      { provide: EVENT_LIST_STATUSES, useValue: ['published', 'live'] },
      { provide: EVENTS_REPOSITORY, useValue: { listMine: repoCalls, findBySlug: repoCalls } },
      { provide: LABELS_REPOSITORY, useValue: { listOverrides: repoCalls } },
      { provide: CACHED_READS, useValue: reads },
    ],
  });
  return { repoCalls };
}

const resolveList = () => TestBed.runInInjectionContext(() => eventListResolver({} as never, {} as never));
const resolveEvent = (slug: string, query: Record<string, string> = {}) =>
  TestBed.runInInjectionContext(() => eventResolver({ paramMap: convertToParamMap({ slug }), queryParamMap: convertToParamMap(query) } as never, {} as never));

describe('the default reads (no cache provided, as in manage)', () => {
  it('ask the repositories every time and report nothing as refreshing', async () => {
    const listMine = vi.fn(async () => ({ ok: true, value: [ev('a', 'a')] }));
    const findBySlug = vi.fn(async () => ({ ok: true, value: [ev('a', 'a')] }));
    const listOverrides = vi.fn(async () => ({ ok: true, value: [] }));
    TestBed.configureTestingModule({
      providers: [
        { provide: EVENTS_REPOSITORY, useValue: { listMine, findBySlug } },
        { provide: LABELS_REPOSITORY, useValue: { listOverrides } },
        { provide: NETWORK, useValue: { isOnline: () => true, onOnline: () => () => undefined } },
      ],
    });
    const reads = TestBed.inject(CACHED_READS);
    const live = await reads.myEvents(['live']);
    expect(live.get().data).toHaveLength(1);
    expect(live.get().refreshing).toBe(false);
    expect(listMine).toHaveBeenCalledWith({ statuses: ['live'] });
    await reads.eventsBySlug('a');
    await reads.myEvents(['live']);
    expect(listMine).toHaveBeenCalledTimes(2); // nothing is remembered between reads
    expect(await reads.eventLabels('a')).toEqual([]);
  });

  it('make no request while offline', async () => {
    const listMine = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: EVENTS_REPOSITORY, useValue: { listMine, findBySlug: listMine } },
        { provide: NETWORK, useValue: { isOnline: () => false, onOnline: () => () => undefined } },
      ],
    });
    const reads = TestBed.inject(CACHED_READS);
    expect((await reads.myEvents()).get().offline).toBe(true);
    expect(await reads.eventsBySlug('a')).toEqual({ state: 'offline' });
    expect(listMine).not.toHaveBeenCalled();
  });

  it('read the event content with one request and remember nothing', async () => {
    const content = { faqGroups: [], faqEntries: [], venues: [{ id: 'v1' }], infoPages: [] };
    const listContent = vi.fn(async () => ({ ok: true, value: content }));
    TestBed.configureTestingModule({
      providers: [
        { provide: CONTENT_REPOSITORY, useValue: { listContent } },
        { provide: NETWORK, useValue: { isOnline: () => true, onOnline: () => () => undefined } },
      ],
    });
    const reads = TestBed.inject(CACHED_READS);
    const live = await reads.eventContent('a');
    expect(live.get()).toMatchObject({ data: content, refreshing: false, error: null });
    expect(live.get().lastRefreshedAt).not.toBeNull();
    await reads.refreshEventContent('a');
    expect(listContent).toHaveBeenCalledTimes(2);
    expect(listContent).toHaveBeenCalledWith('a');
  });

  it('read no event content while offline, and report a failed read by its label key', async () => {
    const listContent = vi.fn(async () => ({ ok: false, labelKey: 'content.error.generic' }));
    const online = { v: false };
    TestBed.configureTestingModule({
      providers: [
        { provide: CONTENT_REPOSITORY, useValue: { listContent } },
        { provide: NETWORK, useValue: { isOnline: () => online.v, onOnline: () => () => undefined } },
      ],
    });
    const reads = TestBed.inject(CACHED_READS);
    expect((await reads.eventContent('a')).get()).toMatchObject({ offline: true, lastRefreshedAt: null });
    expect(listContent).not.toHaveBeenCalled();
    online.v = true;
    expect((await reads.refreshEventContent('a')).error).toBe('content.error.generic');
  });

  it('the cache lifecycle does nothing by default', async () => {
    TestBed.configureTestingModule({});
    const lifecycle = TestBed.inject(CACHE_LIFECYCLE);
    await expect(lifecycle.bindUser('u1')).resolves.toBeUndefined();
    await expect(lifecycle.clear()).resolves.toBeUndefined();
  });
});

describe('eventListResolver with the cache', () => {
  it('returns stored events at once, without waiting for the refresh, and hands the page the live result', async () => {
    const { live, land } = movingLive(result({ data: [ev('a', 'a')], lastRefreshedAt: 1, refreshing: true }), result({ data: [ev('a', 'a'), ev('b', 'b')], lastRefreshedAt: 2 }));
    const { repoCalls } = setup({ myEvents: async () => live });
    const data = (await resolveList()) as Extract<EventListData, { kind: 'list' }>;
    expect(data.events).toHaveLength(1);
    expect(data.live?.get().refreshing).toBe(true);
    land();
    expect(data.live?.get().data).toHaveLength(2);
    expect(repoCalls).not.toHaveBeenCalled();
  });

  it('waits for the first load when nothing is stored yet', async () => {
    const { live, land } = movingLive(result({ refreshing: true }), result({ data: [ev('a', 'a'), ev('b', 'b')], lastRefreshedAt: 2 }));
    setup({ myEvents: async () => live });
    const pending = resolveList();
    land();
    expect(((await pending) as Extract<EventListData, { kind: 'list' }>).events).toHaveLength(2);
  });

  it('offline with nothing stored is the offline state, offline with stored events is the list', async () => {
    setup({ myEvents: async () => staticLive(result({ offline: true })) }, { online: false });
    expect(await resolveList()).toEqual({ kind: 'offline' });
    TestBed.resetTestingModule();
    setup({ myEvents: async () => staticLive(result({ data: [ev('a', 'a'), ev('b', 'b')], lastRefreshedAt: 1, offline: true })) }, { online: false });
    expect(((await resolveList()) as EventListData).kind).toBe('list');
  });

  it('online with nothing stored and a failed load is an error', async () => {
    setup({ myEvents: async () => staticLive(result({ error: 'shell.error.generic' })) });
    expect(await resolveList()).toEqual({ kind: 'error' });
  });

  it('still sends an attendee with exactly one stored event straight to it', async () => {
    setup({ myEvents: async () => staticLive(result({ data: [ev('a', 'spring')], lastRefreshedAt: 1 })) }, { autoOpen: true });
    const redirect = (await resolveList()) as RedirectCommand;
    expect(TestBed.inject(Router).serializeUrl(redirect.redirectTo)).toBe('/e/spring');
  });
});

describe('eventResolver with the cache', () => {
  const labelRow = { eventId: 'a', key: 'shell.events.title', value: 'My sessions' };

  it('opens a previously opened event offline, with its stored name and label overrides', async () => {
    setup({ eventsBySlug: async () => ({ state: 'ok', events: [ev('a', 'spring')] }), eventLabels: async () => [labelRow] }, { online: false });
    const res = await resolveEvent('spring');
    expect(res).toMatchObject({ kind: 'found', event: { name: 'Event a' } });
    expect((res as { labels: { t: (k: string) => string } }).labels.t('shell.events.title')).toBe('My sessions');
    expect(TestBed.inject(ActiveEventStore).event()?.name).toBe('Event a');
  });

  it('an event the person can no longer read (gone from the refreshed list) is not found', async () => {
    setup({ eventsBySlug: async () => ({ state: 'ok', events: [] }) });
    expect(await resolveEvent('revoked')).toEqual({ kind: 'notFound' });
  });

  it('an address with nothing stored, offline, is the offline state; a failed first load is an error', async () => {
    const answers: EventsBySlug[] = [{ state: 'offline' }, { state: 'error' }];
    setup({ eventsBySlug: async () => answers.shift() ?? { state: 'error' } });
    expect(await resolveEvent('x')).toEqual({ kind: 'offline' });
    expect(await resolveEvent('x')).toEqual({ kind: 'error' });
  });

  it('opening B after A leaves nothing of A: the store is emptied first', async () => {
    setup({ eventsBySlug: async (slug) => ({ state: 'ok', events: [ev(slug, slug)] }), eventLabels: async () => [] });
    await resolveEvent('a');
    const store = TestBed.inject(ActiveEventStore);
    const seen: (string | undefined)[] = [];
    const pending = resolveEvent('b');
    seen.push(store.event()?.name); // while B loads
    await pending;
    expect(seen).toEqual([undefined]);
    expect(store.event()?.name).toBe('Event b');
  });

  it('two stored events behind one address go to the chooser, and ?org= picks one', async () => {
    setup({ eventsBySlug: async () => ({ state: 'ok', events: [ev('a', 's', 'o1'), ev('b', 's', 'o2')] }), eventLabels: async () => [] });
    expect(await resolveEvent('s')).toBeInstanceOf(RedirectCommand);
    expect(await resolveEvent('s', { org: 'o2' })).toMatchObject({ kind: 'found', event: { id: 'b' } });
  });
});

describe('combining the four content tables', () => {
  const part = <T>(over: Partial<CachedResult<T>> = {}): CachedResult<T> => ({ data: [], refreshing: false, lastRefreshedAt: 100, error: null, offline: false, nextRefreshAllowedAt: null, ...over });
  const parts = (over: Partial<Record<'faqGroups' | 'faqEntries' | 'venues' | 'infoPages', Partial<CachedResult<never>>>> = {}) => ({
    faqGroups: part<never>(over.faqGroups), faqEntries: part<never>(over.faqEntries), venues: part<never>(over.venues), infoPages: part<never>(over.infoPages),
  });

  it('is refreshing if any table is, uses the oldest refresh time and the first error', () => {
    const r = mergeContent(parts({ venues: { refreshing: true, lastRefreshedAt: 50 }, infoPages: { error: 'content.error.generic' } }));
    expect(r).toMatchObject({ refreshing: true, lastRefreshedAt: 50, error: 'content.error.generic', offline: false });
  });

  it('has no refresh time until every table has loaded once', () => {
    expect(mergeContent(parts({ faqEntries: { lastRefreshedAt: null } })).lastRefreshedAt).toBeNull();
  });

  it('refuses a refresh only when every table would', () => {
    expect(mergeContent(parts({ venues: { nextRefreshAllowedAt: 500 } })).nextRefreshAllowedAt).toBeNull();
    const all = { faqGroups: { nextRefreshAllowedAt: 900 }, faqEntries: { nextRefreshAllowedAt: 500 }, venues: { nextRefreshAllowedAt: 700 }, infoPages: { nextRefreshAllowedAt: 800 } };
    expect(mergeContent(parts(all)).nextRefreshAllowedAt).toBe(500);
  });

  it('notifies on a change in any table and finishes when all have', async () => {
    const make = () => {
      let value = part<never>({ refreshing: true });
      const listeners = new Set<(v: CachedResult<never>) => void>();
      let finish!: () => void;
      const done = new Promise<CachedResult<never>>((resolve) => { finish = () => { value = part<never>(); listeners.forEach((l) => l(value)); resolve(value); }; });
      const live: Live<never> = { get: () => value, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), done: () => done };
      return { live, finish };
    };
    const t = { faqGroups: make(), faqEntries: make(), venues: make(), infoPages: make() };
    const combined = combineContent({ faqGroups: t.faqGroups.live, faqEntries: t.faqEntries.live, venues: t.venues.live, infoPages: t.infoPages.live });
    const seen: boolean[] = [];
    const off = combined.subscribe((v) => seen.push(v.refreshing));
    expect(combined.get().refreshing).toBe(true);
    const finished = combined.done();
    Object.values(t).forEach((x) => x.finish());
    expect((await finished).refreshing).toBe(false);
    expect(seen.at(-1)).toBe(false);
    off();
  });
});
