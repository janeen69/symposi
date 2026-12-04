import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { EVENT_LIST_STATUSES } from '../active-event';
import { NETWORK } from '../network';
import { SessionStore } from '../session-store';
import { EVENTS_REPOSITORY } from '../symposi';
import { EventChooserPage, EventListPage } from './event-list.pages';
import { SHELL_OPTIONS } from './shell-options';

const ev = (id: string, slug: string, org = 'o1') => ({ id, organisationId: org, slug, name: 'Event ' + id, status: 'live', startDate: '2027-05-01', endDate: '2027-05-02', timezone: 'UTC', primaryColour: null, accentColour: null });

function setup(options: { events?: ReturnType<typeof ev>[]; expired?: boolean; online?: boolean; autoOpen?: boolean; statuses?: string[]; query?: Record<string, string> } = {}) {
  const expired = signal(options.expired ?? false);
  const listMine = vi.fn(async () => ({ ok: true, value: options.events ?? [] }));
  const findBySlug = vi.fn(async (slug: string) => ({ ok: true, value: (options.events ?? []).filter((e) => e.slug === slug) }));
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
      { provide: SessionStore, useValue: { start: async () => undefined, expired } },
      { provide: EVENTS_REPOSITORY, useValue: { listMine, findBySlug } },
      { provide: NETWORK, useValue: { isOnline: () => options.online ?? true, onOnline: () => () => undefined } },
      { provide: SHELL_OPTIONS, useValue: { autoOpenSingleEvent: options.autoOpen ?? false } },
      { provide: EVENT_LIST_STATUSES, useValue: options.statuses },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return { expired, listMine, findBySlug, navigate };
}

const settle = () => new Promise((r) => setTimeout(r, 5));

describe('EventListPage', () => {
  it('lists the events from the repository, with the status filter', async () => {
    const { listMine } = setup({ events: [ev('a', 'a'), ev('b', 'b')], statuses: ['published', 'live'] });
    const fixture = TestBed.createComponent(EventListPage);
    await fixture.whenStable();
    expect(listMine).toHaveBeenCalledWith({ statuses: ['published', 'live'] });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="event-name"]').length).toBe(2);
  });

  it('attendees with exactly one event go straight to it', async () => {
    const { navigate } = setup({ events: [ev('a', 'spring')], autoOpen: true });
    TestBed.createComponent(EventListPage);
    await settle();
    expect(navigate).toHaveBeenCalledWith('/e/spring', { replaceUrl: true });
  });

  it('organisers with one event still see the list', async () => {
    const { navigate } = setup({ events: [ev('a', 'spring')], autoOpen: false });
    TestBed.createComponent(EventListPage);
    await settle();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('several events: no automatic navigation', async () => {
    const { navigate } = setup({ events: [ev('a', 'a'), ev('b', 'b')], autoOpen: true });
    TestBed.createComponent(EventListPage);
    await settle();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('two events with one slug are opened with their organisation, so the right one loads', async () => {
    const { navigate } = setup({ events: [ev('a', 'spring', 'o1'), ev('b', 'spring', 'o2')] });
    const fixture = TestBed.createComponent(EventListPage);
    await fixture.whenStable();
    fixture.detectChanges();
    ((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="open-event"]')[1] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/e/spring?org=o2', { replaceUrl: true });
  });

  it('makes no request while expired and offline, shows the offline message, then loads once back online', async () => {
    const { listMine, expired } = setup({ events: [ev('a', 'a'), ev('b', 'b')], expired: true, online: false });
    const fixture = TestBed.createComponent(EventListPage);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(listMine).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="offline"]')).not.toBeNull();

    expired.set(false); // the session store refreshed the session after the network returned
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    expect(listMine).toHaveBeenCalledTimes(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="offline"]')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="event-name"]').length).toBe(2);
  });
});

describe('EventChooserPage', () => {
  it('lists the events that share the slug and opens the chosen one by organisation', async () => {
    const { navigate, findBySlug } = setup({ events: [ev('a', 'spring', 'o1'), ev('b', 'spring', 'o2'), ev('c', 'other')], query: { slug: 'spring' } });
    const fixture = TestBed.createComponent(EventChooserPage);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(findBySlug).toHaveBeenCalledWith('spring', undefined);
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="event-name"]');
    expect(rows.length).toBe(2);
    ((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="open-event"]')[0] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/e/spring?org=o1', { replaceUrl: true });
  });
});
