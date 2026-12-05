import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, type ParamMap } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import { ActiveEventStore, CACHED_READS, EMPTY_CONTENT, EventContentStore, type CachedReads, type ContentResult, type LiveContent } from '@symposi/angular-core';
import type { EventContent } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { FaqPage } from './faq.page';
import { EventHomePage, formatEventDates } from './event-home.page';
import { InfoPagePage } from './info-page.page';
import { InfoPagesPage } from './info-pages.page';
import { VenuesPage } from './venues.page';
import { activeAreaId } from './menu';

const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const group = (id: string, title: string, isPublished = true, sortOrder = 0) => ({ ...base, id, title, isPublished, sortOrder });
const entry = (id: string, groupId: string, question: string, answerMd = 'Answer', isPublished = true, sortOrder = 0) => ({ ...base, id, groupId, question, answerMd, isPublished, sortOrder });
const venue = (id: string, name: string, address: string | null = null, notesMd: string | null = null, isPublished = true) => ({ ...base, id, name, address, notesMd, isPublished });
const page = (id: string, slug: string, title: string, bodyMd = 'Body', isPublished = true, sortOrder = 0) => ({ ...base, id, slug, title, bodyMd, isPublished, sortOrder });
const content = (over: Partial<EventContent> = {}): EventContent => ({ ...EMPTY_CONTENT, ...over });
const result = (data: EventContent, over: Partial<ContentResult> = {}): ContentResult => ({ data, refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null, ...over });

const event = (id = 'a') => ({ id, organisationId: 'o', slug: id, name: 'Spring Summit', status: 'live' as const, startDate: '2027-05-01', endDate: '2027-05-03', timezone: 'Europe/London', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });

/** A content read the test can move: what is stored first, what a refresh brings later. */
function setup(initial: ContentResult | Promise<ContentResult>, options: { pageSlug?: string; overrides?: { eventId: string; key: string; value: string }[] } = {}) {
  const subject = new BehaviorSubject<ParamMap>(convertToParamMap({}));
  const listeners = new Set<(v: ContentResult) => void>();
  let current: ContentResult = result(content());
  const live: LiveContent = {
    get: () => current,
    subscribe: (l) => (listeners.add(l), () => listeners.delete(l)),
    done: async () => current,
  };
  const push = (v: ContentResult) => { current = v; listeners.forEach((l) => l(v)); };
  const refreshEventContent = vi.fn(async () => current);
  const eventContent = vi.fn(async (): Promise<LiveContent> => { current = await initial; return live; });
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: CACHED_READS, useValue: { eventContent, refreshEventContent } satisfies Partial<CachedReads> },
      { provide: ActivatedRoute, useValue: { paramMap: subject.asObservable() } },
    ],
  });
  subject.next(convertToParamMap({ pageSlug: options.pageSlug ?? '' }));
  const active = TestBed.inject(ActiveEventStore);
  active.resolution.set({ kind: 'found', event: event(), labels: createEventLabelResolver('a', options.overrides ?? []) });
  return { active, push, eventContent, refreshEventContent, store: TestBed.inject(EventContentStore) };
}

async function render<T>(component: new () => T) {
  const fixture = TestBed.createComponent(component);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, q: (sel: string) => host.querySelector(sel), all: (sel: string) => [...host.querySelectorAll(sel)] as HTMLElement[] };
}

describe('FAQ screen', () => {
  it('shows published groups with their published questions in order, each opening to its answer', async () => {
    setup(result(content({
      faqGroups: [group('g2', 'Travel', true, 2), group('g1', 'General', true, 1), group('g3', 'Hidden', false)],
      faqEntries: [entry('e1', 'g1', 'Where?', 'Here **now**'), entry('e2', 'g1', 'Secret', 'x', false), entry('e3', 'g2', 'Parking?'), entry('e4', 'g3', 'In hidden group')],
    })));
    const { all, host } = await render(FaqPage);
    expect(all('[data-testid="faq-group"] h2').map((h) => h.textContent)).toEqual(['General', 'Travel']);
    expect(all('[data-testid="faq-entry"] summary').map((s) => s.textContent)).toEqual(['Where?', 'Parking?']);
    expect(host.querySelector('details strong')?.textContent).toBe('now');
    expect(host.textContent).not.toContain('Secret');
    expect(host.textContent).not.toContain('In hidden group');
  });

  it('does not show a published group that has no published questions', async () => {
    setup(result(content({ faqGroups: [group('g1', 'Empty group')], faqEntries: [entry('e1', 'g1', 'Draft', 'x', false)] })));
    const { q, host } = await render(FaqPage);
    expect(host.textContent).not.toContain('Empty group');
    expect(q('[data-testid="faq-empty"]')?.textContent).toContain('No questions have been published yet.');
  });

  it('uses the event’s own wording', async () => {
    setup(result(content()), { overrides: [{ eventId: 'a', key: 'faq.empty_state', value: 'Ask us anything soon' }] });
    const { q } = await render(FaqPage);
    expect(q('[data-testid="faq-empty"]')?.textContent).toContain('Ask us anything soon');
  });

  it('keeps organiser text literal', async () => {
    setup(result(content({ faqGroups: [group('g1', '<b>G</b>')], faqEntries: [entry('e1', 'g1', '<img src=x onerror=alert(1)>', '<script>alert(1)</script> [x](javascript:alert(1))')] })));
    const { host } = await render(FaqPage);
    expect(host.querySelector('script, img, h2 b')).toBeNull();
    expect(host.querySelector('a')).toBeNull();
    expect(host.textContent).toContain('<script>alert(1)</script>');
    expect(host.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('venues screen', () => {
  it('shows name, address with its line breaks as text, and Markdown notes', async () => {
    setup(result(content({ venues: [venue('v1', 'Main Hall', '1 High Street\nTown\nAB1 2CD', 'Doors at **8**'), venue('v2', 'Annex', null, null, false)] })));
    const { q, all, host } = await render(VenuesPage);
    expect(all('[data-testid="venue"] h2').map((h) => h.textContent)).toEqual(['Main Hall']);
    expect(q('[data-testid="venue-address"]')?.textContent).toBe('1 High Street\nTown\nAB1 2CD');
    expect(host.querySelector('strong')?.textContent).toBe('8');
    expect(host.textContent).toContain('Address');
  });

  it('shows a venue with only a name, without an empty address heading', async () => {
    setup(result(content({ venues: [venue('v1', 'Main Hall')] })));
    const { q, host } = await render(VenuesPage);
    expect(host.querySelector('h3')).toBeNull();
    expect(q('[data-testid="venue-address"]')).toBeNull();
  });

  it('never interprets an address as markup', async () => {
    setup(result(content({ venues: [venue('v1', 'Hall', '<b>Floor 2</b>')] })));
    const { q, host } = await render(VenuesPage);
    expect(q('[data-testid="venue-address"]')?.textContent).toBe('<b>Floor 2</b>');
    expect(host.querySelector('[data-testid="venue-address"] b')).toBeNull();
  });

  it('says so when nothing is published', async () => {
    setup(result(content({ venues: [venue('v1', 'Hidden', null, null, false)] })));
    expect((await render(VenuesPage)).q('[data-testid="venues-empty"]')?.textContent).toContain('No venues have been published yet.');
  });
});

describe('information pages', () => {
  it('lists published pages by title in the organiser’s order', async () => {
    setup(result(content({ infoPages: [page('p2', 'wifi', 'Wi-Fi', 'b', true, 2), page('p1', 'about', 'About', 'b', true, 1), page('p3', 'draft', 'Draft', 'b', false)] })));
    const { all } = await render(InfoPagesPage);
    expect(all('[data-testid="pages-list"] ion-item').map((i) => i.textContent?.trim())).toEqual(['About', 'Wi-Fi']);
  });

  it('says so when there are no published pages', async () => {
    setup(result(content()));
    expect((await render(InfoPagesPage)).q('[data-testid="pages-empty"]')?.textContent).toContain('No pages have been published yet.');
  });

  it('reads one page: title and Markdown body', async () => {
    setup(result(content({ infoPages: [page('p1', 'about', 'About us', 'We are **great**\n\n- one\n- two')] })), { pageSlug: 'about' });
    const { q, host } = await render(InfoPagePage);
    expect(q('[data-testid="info-page"] h1')?.textContent).toBe('About us');
    expect(host.querySelector('strong')?.textContent).toBe('great');
    expect(host.querySelectorAll('li')).toHaveLength(2);
  });

  it.each([['an unknown slug', 'nope'], ['an unpublished page', 'draft']])('shows the not-available label with a way back for %s', async (_, slug) => {
    setup(result(content({ infoPages: [page('p1', 'about', 'About'), page('p2', 'draft', 'Draft', 'b', false)] })), { pageSlug: slug });
    const { q } = await render(InfoPagePage);
    expect(q('[data-testid="page-not-found"]')?.textContent).toContain('This page is not available.');
    expect(q('[data-testid="pages-back"]')?.textContent).toContain('Back to information');
    expect(q('[data-testid="info-page"]')).toBeNull();
  });

  it('keeps a hostile body literal and drops dangerous links but keeps safe ones as external links', async () => {
    setup(result(content({ infoPages: [page('p1', 'x', 'X', '<script>alert(1)</script>\n\n[bad](javascript:alert(1)) [good](https://example.org)')] })), { pageSlug: 'x' });
    const { host } = await render(InfoPagePage);
    expect(host.querySelector('script')).toBeNull();
    expect(host.textContent).toContain('<script>alert(1)</script>');
    const links = [...host.querySelectorAll('article a')] as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.org']);
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('content states', () => {
  it('nothing stored and offline: the offline message with its label key, no content', async () => {
    setup(result(content(), { lastRefreshedAt: null, offline: true }));
    const { q } = await render(FaqPage);
    expect(q('[data-testid="content-offline"]')?.textContent).toContain('You are offline.');
    expect(q('[data-testid="faq-empty"]')).toBeNull();
  });

  it('nothing stored and the first load running: a loading state, not the empty state', async () => {
    setup(result(content(), { lastRefreshedAt: null, refreshing: true }));
    const { q } = await render(VenuesPage);
    expect(q('[data-testid="content-loading"]')).not.toBeNull();
    expect(q('[data-testid="venues-empty"]')).toBeNull();
  });

  it('nothing stored and a failed load: the error message', async () => {
    setup(result(content(), { lastRefreshedAt: null, error: 'content.error.generic' }));
    expect((await render(FaqPage).then((r) => r.q('[data-testid="content-error"]')))).not.toBeNull();
  });

  it('stored content offline and stale: shows it with the offline-stale label, and no loading bar', async () => {
    setup(result(content({ venues: [venue('v1', 'Hall')] }), { offline: true }));
    const { q, host } = await render(VenuesPage);
    expect(host.textContent).toContain('Hall');
    expect(q('[data-testid="refresh-offline"]')?.textContent).toContain('You are offline. Showing the last saved information.');
    expect(q('[data-testid="refreshing"]')).toBeNull();
  });

  it('stored content refreshing: shows the stored rows and a loading bar, then the fresh rows', async () => {
    const { push } = setup(result(content({ venues: [venue('v1', 'Old hall')] }), { refreshing: true }));
    const { fixture, q, host } = await render(VenuesPage);
    expect(host.textContent).toContain('Old hall');
    expect(q('[data-testid="refreshing"]')).not.toBeNull();
    push(result(content({ venues: [venue('v2', 'New hall')] }), { lastRefreshedAt: 2 }));
    fixture.detectChanges();
    expect(host.textContent).toContain('New hall');
    expect(host.textContent).not.toContain('Old hall');
    expect(q('[data-testid="refreshing"]')).toBeNull();
  });

  it('the refresh button asks the cache for a refresh of the open event', async () => {
    const { refreshEventContent } = setup(result(content({ venues: [venue('v1', 'Hall')] })));
    const { fixture, q } = await render(VenuesPage);
    (q('[data-testid="refresh-button"]') as HTMLElement).click();
    await fixture.whenStable();
    expect(refreshEventContent).toHaveBeenCalledWith('a');
  });

  it('shows the try-again-later hint and disables the button inside the minimum interval', async () => {
    setup(result(content({ venues: [venue('v1', 'Hall')] }), { nextRefreshAllowedAt: Date.now() + 20_000 }));
    const { q } = await render(VenuesPage);
    expect(q('[data-testid="refresh-wait"]')?.textContent).toContain('You have just refreshed.');
    expect((q('[data-testid="refresh-button"]') as HTMLElement & { disabled?: boolean }).disabled).toBe(true);
  });
});

describe('content never crosses events', () => {
  it('empties when another event opens, before the new content arrives, and when none is open', async () => {
    const { active, store } = setup(result(content({ venues: [venue('v1', 'Event A hall')] })));
    const { fixture, host } = await render(VenuesPage);
    expect(host.textContent).toContain('Event A hall');
    const never = new Promise<ContentResult>(() => undefined);
    TestBed.inject(CACHED_READS).eventContent = async () => ({ get: () => result(content()), subscribe: () => () => undefined, done: () => never });
    active.clear();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(store.venues()).toEqual([]);
    active.resolution.set({ kind: 'found', event: event('b'), labels: createEventLabelResolver('b', []) });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(store.venues()).toEqual([]);
  });

  it('ignores a late answer for an event that is no longer open', async () => {
    const { active, store } = setup(result(content()));
    TestBed.createComponent(VenuesPage).detectChanges();
    await Promise.resolve();
    let release!: (r: ContentResult) => void;
    const late = new Promise<ContentResult>((resolve) => { release = resolve; });
    const reads = TestBed.inject(CACHED_READS);
    reads.eventContent = async () => { const v = await late; return { get: () => v, subscribe: () => () => undefined, done: async () => v }; };
    active.resolution.set({ kind: 'found', event: event('b'), labels: createEventLabelResolver('b', []) });
    TestBed.tick();
    await Promise.resolve();
    active.clear(); // B closes before its answer lands
    TestBed.tick();
    release(result(content({ venues: [venue('v9', 'Late hall')] })));
    await new Promise((r) => setTimeout(r, 0));
    expect(store.venues()).toEqual([]);
  });
});

describe('event home', () => {
  it('shows the name, the intro and the dates with the zone, and a link to each area', async () => {
    setup(result(content()));
    const { q, all } = await render(EventHomePage);
    expect(q('[data-testid="event-title"]')?.textContent).toBe('Spring Summit');
    expect(q('[data-testid="home-intro"]')?.textContent).toBe('Welcome to Spring Summit.');
    expect(q('[data-testid="home-dates"]')?.textContent).toContain('(Europe/London)');
    expect(all('[data-testid^="home-link-"]').map((l) => l.getAttribute('data-testid'))).toEqual(['home-link-schedule', 'home-link-polls', 'home-link-info', 'home-link-faq', 'home-link-venues']);
  });

  it('uses the organiser’s wording for the intro', async () => {
    setup(result(content()), { overrides: [{ eventId: 'a', key: 'home.intro', value: 'Hello to {{event}}!' }] });
    expect((await render(EventHomePage)).q('[data-testid="home-intro"]')?.textContent).toBe('Hello to Spring Summit!');
  });

  it('loads the event’s content, so it is stored for offline use', async () => {
    const { eventContent } = setup(result(content()));
    await render(EventHomePage);
    expect(eventContent).toHaveBeenCalledWith('a');
  });
});

describe('formatEventDates', () => {
  const labels = { t: (key: string, p?: Record<string, unknown>) => `${key}|${p?.['start']}|${p?.['end']}|${p?.['timezone']}` };
  it('uses the single-day label for one day and the range label otherwise, naming the zone', () => {
    expect(formatEventDates('2027-05-01', '2027-05-01', 'Europe/London', labels)).toMatch(/^home\.date_single\|.+\|undefined\|Europe\/London$/);
    expect(formatEventDates('2027-05-01', '2027-05-03', 'Europe/London', labels)).toMatch(/^home\.dates\|.+\|.+\|Europe\/London$/);
  });

  it('does not shift the calendar day whatever the device zone', () => {
    const l = { t: (_: string, p?: Record<string, unknown>) => String(p?.['start']) };
    expect(formatEventDates('2027-05-01', '2027-05-01', 'Pacific/Auckland', l)).toContain('1');
    expect(formatEventDates('2027-05-01', '2027-05-01', 'Pacific/Auckland', l)).toContain('2027');
  });

  it('falls back to the raw text for an unreadable date', () => {
    expect(formatEventDates('soon', 'soon', 'UTC', { t: (_: string, p?: Record<string, unknown>) => String(p?.['start']) })).toBe('soon');
  });
});

describe('active area', () => {
  it.each([['/e/spring', 'home'], ['/e/spring/faq', 'faq'], ['/e/spring/schedule', 'schedule'], ['/e/spring/schedule/s1?org=o', 'schedule'], ['/e/spring/pages', 'info'], ['/e/spring/pages/about?org=o', 'info'], ['/e/spring/venues#x', 'venues'], ['/e/spring/other', 'home']])('%s is %s', (url, id) => {
    expect(activeAreaId(url)).toBe(id);
  });
});
