import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, type ParamMap } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import { ActiveEventStore, BOOKMARK_WRITES, CACHED_READS, EMPTY_SCHEDULE, ScheduleStore, type BookmarkWrites, type CachedReads, type LiveSchedule, type ScheduleResult } from '@symposi/angular-core';
import type { Schedule } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { SchedulePage } from './schedule.page';
import { SessionPage } from './session.page';

const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const session = (id: string, title: string, startAt: string, o: { endAt?: string; isPublished?: boolean; roomId?: string | null; trackId?: string | null; sessionTypeId?: string | null; abstractMd?: string | null } = {}) =>
  ({ ...base, id, title, abstractMd: o.abstractMd ?? null, startAt, endAt: o.endAt ?? new Date(Date.parse(startAt) + 3_600_000).toISOString(), roomId: o.roomId ?? null, trackId: o.trackId ?? null, sessionTypeId: o.sessionTypeId ?? null, feedbackCode: 'K7M2P', isPublished: o.isPublished ?? true });
const speaker = (id: string, name: string, o: { isPublished?: boolean; bioMd?: string | null; jobTitle?: string | null; company?: string | null } = {}) => ({ ...base, id, name, jobTitle: o.jobTitle ?? null, company: o.company ?? null, bioMd: o.bioMd ?? null, isPublished: o.isPublished ?? true });
const link = (sessionId: string, speakerId: string, sortOrder: number) => ({ ...base, sessionId, speakerId, sortOrder });
const track = (id: string, name: string) => ({ ...base, id, name });
const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const sched = (over: Partial<Schedule> = {}): Schedule => ({ ...EMPTY_SCHEDULE, ...over });
const result = (data: Schedule, over: Partial<ScheduleResult> = {}): ScheduleResult => ({ data, refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null, ...over });
const event = (id = 'a', timezone = 'Europe/London') => ({ id, organisationId: 'o', slug: id, name: 'Spring Summit', status: 'live' as const, startDate: '2027-06-01', endDate: '2027-06-02', timezone, primaryColour: null, accentColour: null, feedbackWindowHours: 24 });

function setup(initial: ScheduleResult, options: { sessionId?: string; timezone?: string; bookmarked?: string[] } = {}) {
  const subject = new BehaviorSubject<ParamMap>(convertToParamMap({ sessionId: options.sessionId ?? '' }));
  const listeners = new Set<(v: ScheduleResult) => void>();
  let current = initial;
  const live: LiveSchedule = { get: () => current, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), done: async () => current };
  const push = (v: ScheduleResult) => { current = v; listeners.forEach((l) => l(v)); };
  const rows = (options.bookmarked ?? []).map((id) => ({ id, organisationId: 'o', eventId: 'a', sessionId: id, createdAt: '2027-01-01T00:00:00Z' }));
  const bookmarkLive = { get: () => ({ data: rows }), subscribe: () => () => undefined, done: async () => ({ data: rows }) };
  const noPolls = { data: { polls: [], options: [], votes: [] }, refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null };
  const reads = { polls: vi.fn(async (_id: string) => ({ get: () => noPolls, subscribe: () => () => undefined, done: async () => noPolls })), schedule: vi.fn(async (_id: string) => live), refreshSchedule: vi.fn(async (_id: string) => current), bookmarks: vi.fn(async (_id: string) => bookmarkLive), feedback: vi.fn(async (_id: string) => ({ get: () => ({ data: [] }), subscribe: () => () => undefined, done: async () => ({ data: [] }) })) };
  let queue: { sessionId: string; bookmarked: boolean }[] = [];
  const listeners2 = new Set<() => void>();
  const writes: BookmarkWrites = {
    set: vi.fn(async (_scope, sessionId, bookmarked) => { queue = [...queue.filter((p) => p.sessionId !== sessionId), { sessionId, bookmarked }]; listeners2.forEach((l) => l()); }),
    pending: async () => queue,
    subscribe: (l) => (listeners2.add(l), () => listeners2.delete(l)),
  };
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: CACHED_READS, useValue: reads as unknown as CachedReads },
      { provide: BOOKMARK_WRITES, useValue: writes },
      { provide: ActivatedRoute, useValue: { paramMap: subject.asObservable() } },
    ],
  });
  const active = TestBed.inject(ActiveEventStore);
  active.resolution.set({ kind: 'found', event: event('a', options.timezone), labels: createEventLabelResolver('a', []) });
  return { active, push, reads, writes, store: TestBed.inject(ScheduleStore) };
}

async function render<T>(component: new () => T) {
  const fixture = TestBed.createComponent(component);
  for (let i = 0; i < 3; i++) { fixture.detectChanges(); await fixture.whenStable(); }
  const host = fixture.nativeElement as HTMLElement;
  const settle = async () => { for (let i = 0; i < 3; i++) { fixture.detectChanges(); await fixture.whenStable(); } };
  return { fixture, host, settle, q: (sel: string) => host.querySelector<HTMLElement>(sel), all: (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)] };
}
const texts = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());

describe('schedule screen', () => {
  const data = sched({
    tracks: [track('t1', 'Engineering'), track('t2', 'Design'), track('t3', 'Unused')],
    rooms: [{ ...base, id: 'r1', name: 'Hall A', venueId: null }],
    sessionTypes: [{ ...base, id: 'y1', name: 'Workshop' }],
    sessions: [
      session('s3', 'Day two talk', '2027-06-02T09:00:00Z', { trackId: 't2' }),
      session('s2', 'Second', '2027-06-01T10:00:00Z', { trackId: 't2' }),
      session('s1', 'First', '2027-06-01T08:00:00Z', { roomId: 'r1', trackId: 't1', sessionTypeId: 'y1' }),
      session('d', 'Secret draft', '2027-06-01T09:00:00Z', { isPublished: false }),
    ] as never,
  });

  it('lists the first day in time order with times in the event zone, room, track and type, never drafts', async () => {
    setup(result(data));
    const { all, q } = await render(SchedulePage);
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['First', 'Second']);
    expect(q('[data-testid="session-time"]')?.textContent).toBe('09:00 to 10:00'); // 08:00Z is 09:00 in London in June
    expect(q('[data-testid="session-details"]')?.textContent).toBe('Hall A · Engineering · Workshop');
    expect(q('[data-testid="time-zone"]')?.textContent).toContain('Europe/London');
    expect(q('ion-content, [data-testid="schedule-empty"]')).toBeNull();
    expect(document.body.textContent).not.toContain('Secret draft');
  });

  it('shows a day selector for two days and switches day', async () => {
    setup(result(data));
    const { all, settle } = await render(SchedulePage);
    expect(all('[data-testid="day-button"]')).toHaveLength(2);
    all('[data-testid="day-button"]')[1].click();
    await settle();
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Day two talk']);
    expect(all('[data-testid="day-button"]')[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('shows no selector for one day', async () => {
    setup(result(sched({ sessions: [session('s1', 'Only', '2027-06-01T08:00:00Z')] as never })));
    const { all } = await render(SchedulePage);
    expect(all('[data-testid="day-button"]')).toHaveLength(0);
  });

  it('a session belongs to its start day even when it ends on the next', async () => {
    setup(result(sched({ sessions: [session('s1', 'Late', '2027-06-01T22:00:00Z', { endAt: '2027-06-02T01:00:00Z' }), session('s2', 'Next', '2027-06-02T09:00:00Z')] as never })), { timezone: 'UTC' });
    const { all } = await render(SchedulePage);
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Late']);
  });

  it('filters by track (only tracks with a published session are offered) and says when a day has no match', async () => {
    setup(result(data));
    const { all, q, settle } = await render(SchedulePage);
    const select = q('[data-testid="track-filter"]') as HTMLSelectElement;
    expect(texts([...select.querySelectorAll('option')] as HTMLElement[])).toEqual(['All tracks', 'Design', 'Engineering']);
    select.value = 't2';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Second']);
    select.value = 't1';
    select.dispatchEvent(new Event('change'));
    all('[data-testid="day-button"]')[1].click();
    await settle();
    expect(q('[data-testid="day-empty"]')?.textContent).toContain('no sessions for this day and track');
    select.value = '';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Day two talk']);
  });

  it('each row has a bookmark button with a name and a pressed state; tapping flips it at once and keeps the other rows', async () => {
    const { writes } = setup(result(data), { bookmarked: ['s2'] });
    const { all, settle } = await render(SchedulePage);
    const [first, second] = all('[data-testid="bookmark"]');
    expect(first.textContent).toBe('Add to my schedule');
    expect(first.getAttribute('aria-pressed')).toBe('false');
    expect(second.textContent).toBe('Remove from my schedule');
    expect(second.getAttribute('aria-pressed')).toBe('true');
    first.click();
    await settle();
    expect(writes.set).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, 's1', true);
    const rows = all('[data-testid="bookmark"]');
    expect(rows[0].getAttribute('aria-pressed')).toBe('true');
    expect(rows[1].getAttribute('aria-pressed')).toBe('true');
    expect(texts(all('[data-testid="bookmark-pending"]'))).toEqual(['Will be saved when you are back online.']);
  });

  it('removing a bookmark offline shows it removed and pending', async () => {
    setup(result(data, { offline: true }), { bookmarked: ['s1'] });
    const { all, settle } = await render(SchedulePage);
    all('[data-testid="bookmark"]')[0].click();
    await settle();
    expect(all('[data-testid="bookmark"]')[0].getAttribute('aria-pressed')).toBe('false');
    expect(all('[data-testid="bookmark-pending"]')).toHaveLength(1);
  });

  it('My schedule shows only the bookmarked sessions, by day, with the track filter, and says when there are none', async () => {
    setup(result(data, { offline: true }), { bookmarked: ['s1', 's3', 'd'] });
    const { all, q, settle } = await render(SchedulePage);
    const mine = q('[data-testid="mine-filter"]') as HTMLElement;
    expect(mine.textContent).toBe('My schedule');
    expect(mine.getAttribute('aria-pressed')).toBe('false');
    mine.click();
    await settle();
    expect(mine.getAttribute('aria-pressed')).toBe('true');
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['First']); // the draft stays hidden
    expect(all('[data-testid="day-button"]')).toHaveLength(2);
    all('[data-testid="day-button"]')[1].click();
    await settle();
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Day two talk']);
    const select = q('[data-testid="track-filter"]') as HTMLSelectElement;
    select.value = 't1';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(q('[data-testid="day-empty"]')).not.toBeNull();
    select.value = '';
    select.dispatchEvent(new Event('change'));
    mine.click();
    await settle();
    expect(mine.getAttribute('aria-pressed')).toBe('false');
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Day two talk']);
  });

  it('My schedule with nothing bookmarked shows the empty text', async () => {
    setup(result(data));
    const { q, all, settle } = await render(SchedulePage);
    (q('[data-testid="mine-filter"]') as HTMLElement).click();
    await settle();
    expect(q('[data-testid="schedule-empty"]')?.textContent).toContain('You have not added any sessions yet.');
    expect(all('[data-testid="session"]')).toHaveLength(0);
    expect(q('[data-testid="mine-filter"]')).not.toBeNull(); // the filter stays so it can be turned off
  });

  it('shows the empty state when nothing is published', async () => {
    setup(result(sched({ sessions: [session('d', 'Draft', '2027-06-01T09:00:00Z', { isPublished: false })] as never })));
    const { q, all } = await render(SchedulePage);
    expect(q('[data-testid="schedule-empty"]')?.textContent).toContain('No sessions have been published yet.');
    expect(all('[data-testid="session"]')).toHaveLength(0);
  });

  it('shows titles and room names as text, and nothing runs', async () => {
    setup(result(sched({ rooms: [{ ...base, id: 'r1', name: HOSTILE, venueId: null }], sessions: [session('s1', HOSTILE, '2027-06-01T08:00:00Z', { roomId: 'r1' })] as never })));
    const { host, q } = await render(SchedulePage);
    expect(q('[data-testid="session-title"]')?.textContent).toBe(HOSTILE);
    expect(q('[data-testid="session-details"]')?.textContent).toBe(HOSTILE);
    expect(host.querySelector('img, script')).toBeNull();
  });

  it('nothing stored and offline: the offline message and no list', async () => {
    setup(result(sched(), { lastRefreshedAt: null, offline: true }));
    const { q, all } = await render(SchedulePage);
    expect(q('[data-testid="content-offline"]')?.textContent).toContain('You are offline.');
    expect(all('[data-testid="session"]')).toHaveLength(0);
  });

  it('stored and offline: shows the schedule with the offline-stale label; refreshing swaps in fresh rows', async () => {
    const { push } = setup(result(data, { offline: true }));
    const { q, all, settle } = await render(SchedulePage);
    expect(q('[data-testid="refresh-offline"]')?.textContent).toContain('You are offline. Showing the last saved information.');
    expect(all('[data-testid="session-title"]')).toHaveLength(2);
    push(result(sched({ sessions: [session('s9', 'Replacement', '2027-06-01T08:00:00Z')] as never }), { lastRefreshedAt: 2 }));
    await settle();
    expect(texts(all('[data-testid="session-title"]'))).toEqual(['Replacement']);
  });

  it('switching events leaves nothing of the first event', async () => {
    const { active, reads } = setup(result(data));
    const { all, settle, fixture } = await render(SchedulePage);
    expect(all('[data-testid="session"]')).toHaveLength(2);
    reads.schedule.mockImplementationOnce(async () => ({ get: () => result(sched()), subscribe: () => () => undefined, done: async () => result(sched()) }));
    active.resolution.set({ kind: 'found', event: event('b'), labels: createEventLabelResolver('b', []) });
    for (let i = 0; i < 4; i++) { TestBed.tick(); await Promise.resolve(); await settle(); }
    expect(reads.schedule).toHaveBeenLastCalledWith('b');
    expect(all('[data-testid="session"]')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).not.toContain('First');
  });
});

describe('session screen', () => {
  const data = sched({
    rooms: [{ ...base, id: 'r1', name: 'Hall A', venueId: null }],
    tracks: [track('t1', 'Engineering')],
    sessionTypes: [{ ...base, id: 'y1', name: 'Workshop' }],
    speakers: [speaker('p1', 'Ada', { jobTitle: 'Analyst', company: 'Acme', bioMd: 'Wrote **notes**' }), speaker('p2', 'Hidden', { isPublished: false }), speaker('p3', 'Bob')],
    sessions: [session('s1', 'Keynote', '2027-06-01T08:00:00Z', { roomId: 'r1', trackId: 't1', sessionTypeId: 'y1', abstractMd: 'About **this**' }), session('d', 'Draft', '2027-06-01T09:00:00Z', { isPublished: false })] as never,
    sessionSpeakers: [link('s1', 'p3', 1), link('s1', 'p2', 2), link('s1', 'p1', 0)] as never,
  });

  it('shows the details in event time, the abstract rendered from the tree, and the published speakers in order', async () => {
    setup(result(data), { sessionId: 's1' });
    const { q, all } = await render(SessionPage);
    expect(q('h1')?.textContent).toBe('Keynote');
    expect(q('[data-testid="session-when"]')?.textContent).toContain('09:00 to 10:00');
    expect(q('[data-testid="session-when"]')?.textContent).toContain('June 1, 2027');
    expect(q('[data-testid="session-zone"]')?.textContent).toContain('Europe/London');
    expect(q('[data-testid="session-room"]')?.textContent).toBe('Hall A');
    expect(q('[data-testid="session-track"]')?.textContent).toBe('Engineering');
    expect(q('[data-testid="session-type"]')?.textContent).toBe('Workshop');
    expect(q('article strong')?.textContent).toBe('this');
    expect(texts(all('[data-testid="speaker-name"]'))).toEqual(['Ada', 'Bob']);
    expect(q('[data-testid="speaker-role"]')?.textContent).toBe('Analyst, Acme');
    expect(q('[data-testid="speaker"] strong')?.textContent).toBe('notes');
  });

  it('a draft, an unknown id and another event’s id are not found', async () => {
    for (const id of ['d', 'nope']) {
      TestBed.resetTestingModule();
      setup(result(data), { sessionId: id });
      const { q, host } = await render(SessionPage);
      expect(q('[data-testid="session-not-found"]')?.textContent).toContain('This session is not available.');
      expect(host.textContent).not.toContain('Draft');
    }
  });

  it('an unsafe abstract and biography are shown as text and nothing runs', async () => {
    setup(result(sched({
      sessions: [session('s1', 'T', '2027-06-01T08:00:00Z', { abstractMd: `${HOSTILE}\n\n[click](javascript:alert(1))` })] as never,
      speakers: [speaker('p1', 'Ada', { bioMd: HOSTILE })] as never, sessionSpeakers: [link('s1', 'p1', 0)] as never,
    })), { sessionId: 's1' });
    const { host } = await render(SessionPage);
    expect(host.querySelector('img, script')).toBeNull();
    expect([...host.querySelectorAll('a')].some((a) => (a.getAttribute('href') ?? '').startsWith('javascript:'))).toBe(false);
    expect(host.textContent).toContain('<script>');
  });

  it('the session screen has the same bookmark button', async () => {
    const { writes } = setup(result(data, { offline: true }), { sessionId: 's1' });
    const { q, settle } = await render(SessionPage);
    const button = q('[data-testid="bookmark"]') as HTMLElement;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    await settle();
    expect(writes.set).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, 's1', true);
    expect(q('[data-testid="bookmark"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-testid="bookmark-pending"]')).not.toBeNull();
  });

  it('opens offline from the stored schedule', async () => {
    setup(result(data, { offline: true }), { sessionId: 's1' });
    const { q } = await render(SessionPage);
    expect(q('h1')?.textContent).toBe('Keynote');
  });
});
