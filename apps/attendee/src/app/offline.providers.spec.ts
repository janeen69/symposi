import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CACHED_READS, CACHE_LIFECYCLE, CONTENT_REPOSITORY, EVENTS_REPOSITORY, LABELS_REPOSITORY, NETWORK, SessionStore } from '@symposi/angular-core';
import { provideOffline } from './offline.providers';

const ev = (id: string, slug: string) => ({ id, organisationId: 'o1', slug, name: 'Event ' + id, status: 'live' as const, startDate: '2027-05-01', endDate: '2027-05-02', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });

let n = 0;
async function setup(options: { online?: boolean; expired?: boolean } = {}) {
  // Loaded dynamically, like the app does: the lint rules forbid importing a lazy-loaded library statically.
  const { CacheDb, DexieStore } = await import('@symposi/offline');
  const clock = { t: 1_000_000, now() { return this.t; } };
  const state = { online: options.online ?? true, events: [ev('a', 'spring')], labels: [{ eventId: 'a', key: 'shell.events.title', value: 'Mine' }], content: {} as Record<string, unknown[]> };
  const expired = signal(options.expired ?? false);
  const listMine = vi.fn(async () => ({ ok: true as const, value: state.events }));
  const findBySlug = vi.fn();
  const base = { organisationId: 'o1', eventId: 'a', sortOrder: 0, isPublished: true, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
  state.content = { venues: [{ ...base, id: 'v1', name: 'Hall', address: '1 Road', notesMd: null }] };
  const list = (key: 'faqGroups' | 'faqEntries' | 'venues' | 'infoPages') => vi.fn(async () => ({ ok: true as const, value: (state.content[key] ?? []) as never[] }));
  const contentRepo = { listFaqGroups: list('faqGroups'), listFaqEntries: list('faqEntries'), listVenues: list('venues'), listInfoPages: list('infoPages') };
  const listOverrides = vi.fn(async () => ({ ok: true as const, value: state.labels }));
  let onlineCallback: (() => void) | null = null;
  TestBed.configureTestingModule({
    providers: [
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: (cb: () => void) => { onlineCallback = cb; return () => undefined; } } },
      { provide: SessionStore, useValue: { userId: signal('u1'), expired } },
      { provide: EVENTS_REPOSITORY, useValue: { listMine, findBySlug } },
      { provide: LABELS_REPOSITORY, useValue: { listOverrides } },
      { provide: CONTENT_REPOSITORY, useValue: contentRepo },
      provideOffline({ clock, store: new DexieStore(new CacheDb(`attendee-test-${++n}`, { indexedDB: new IDBFactory(), IDBKeyRange })) }),
    ],
  });
  return { clock, state, expired, contentRepo, listMine, listOverrides, reads: TestBed.inject(CACHED_READS), lifecycle: TestBed.inject(CACHE_LIFECYCLE), reconnect: () => { state.online = true; onlineCallback?.(); } };
}

describe('the attendee offline layer', () => {
  it('reads from the server once, then from the cache while the data is fresh', async () => {
    const { reads, lifecycle, listMine } = await setup();
    await lifecycle.bindUser('u1');
    const first = await reads.myEvents(['live']);
    await first.done();
    expect(first.get().data).toHaveLength(1);
    const second = await reads.myEvents(['live']);
    expect(second.get().refreshing).toBe(false);
    expect(listMine).toHaveBeenCalledTimes(1);
    expect(listMine).toHaveBeenCalledWith({ statuses: ['live'] });
  });

  it('expired and offline: stored events and labels still show, and no repository call is made', async () => {
    const { reads, lifecycle, listMine, listOverrides, state, expired } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.myEvents()).done();
    await reads.eventLabels('a');
    listMine.mockClear();
    listOverrides.mockClear();

    state.online = false;
    expired.set(true);
    const live = await reads.myEvents();
    expect(live.get().data).toHaveLength(1);
    expect(await reads.eventsBySlug('spring')).toMatchObject({ state: 'ok', events: [{ slug: 'spring' }] });
    expect(await reads.eventLabels('a')).toEqual([{ eventId: 'a', key: 'shell.events.title', value: 'Mine' }]);
    expect(listMine).not.toHaveBeenCalled();
    expect(listOverrides).not.toHaveBeenCalled();
  });

  it('nothing stored and offline: the offline state, no call; one call after reconnect', async () => {
    const { reads, lifecycle, listMine, state, reconnect } = await setup({ online: false });
    await lifecycle.bindUser('u1');
    expect(await reads.eventsBySlug('spring')).toEqual({ state: 'offline' });
    expect(listMine).not.toHaveBeenCalled();
    const live = await reads.myEvents();
    expect(live.get().offline).toBe(true);

    reconnect();
    state.online = true;
    await (await reads.myEvents()).done();
    expect(listMine).toHaveBeenCalledTimes(1);
  });

  it('an address the stored list does not know is asked of the server once, and found if it is new', async () => {
    const { reads, lifecycle, listMine, state, clock } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.myEvents()).done();
    clock.t += 31_000; // past the table's minimum interval: inside it the server is not asked again
    state.events = [ev('a', 'spring'), ev('b', 'autumn')]; // published since
    expect(await reads.eventsBySlug('autumn')).toMatchObject({ state: 'ok', events: [{ id: 'b' }] });
    expect(listMine).toHaveBeenCalledTimes(2);
  });

  it('an event the person lost disappears from the list and takes its labels with it', async () => {
    const { reads, lifecycle, state, listOverrides, clock } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.myEvents()).done();
    expect(await reads.eventLabels('a')).toHaveLength(1);
    clock.t += 31_000;
    state.events = []; // membership revoked
    const result = await reads.refreshMyEvents();
    expect(result.data).toEqual([]);
    listOverrides.mockClear();
    state.online = false; // the labels are gone locally, so nothing can come from the cache either
    expect(await reads.eventLabels('a')).toEqual([]);
    expect(listOverrides).not.toHaveBeenCalled();
  });

  it('another person on the same device never sees the first person’s events', async () => {
    const { reads, lifecycle, state } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.myEvents()).done();
    state.online = false;
    await lifecycle.bindUser('u2'); // the cache belongs to u1: it is emptied first
    // SessionStore (fake) still reports u1 as the scope; what matters is that the stored rows are gone.
    expect((await reads.myEvents()).get().data).toEqual([]);
  });

  it('sign-out empties the cache', async () => {
    const { reads, lifecycle, state } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.myEvents()).done();
    await lifecycle.clear();
    state.online = false;
    await lifecycle.bindUser('u1');
    expect((await reads.myEvents()).get().data).toEqual([]);
  });

  it('event content: four requests the first time, none while fresh, offline from the stored rows', async () => {
    const { reads, lifecycle, contentRepo, state } = await setup();
    await lifecycle.bindUser('u1');
    const first = await reads.eventContent('a');
    expect(first.get().refreshing).toBe(true);
    const loaded = await first.done();
    expect(loaded.data.venues).toHaveLength(1);
    expect(loaded.refreshing).toBe(false);
    for (const f of Object.values(contentRepo)) expect(f).toHaveBeenCalledTimes(1);

    const again = await reads.eventContent('a');
    expect(again.get()).toMatchObject({ refreshing: false, data: { venues: [{ name: 'Hall' }] } });
    for (const f of Object.values(contentRepo)) expect(f).toHaveBeenCalledTimes(1);

    state.online = false;
    const offline = await reads.eventContent('a');
    expect(offline.get().data.venues).toHaveLength(1);
    for (const f of Object.values(contentRepo)) expect(f).toHaveBeenCalledTimes(1);
  });

  it('event content: two stale tables are each asked once, and the rest of the set follows', async () => {
    const { reads, lifecycle, contentRepo, clock } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.eventContent('a')).done();
    clock.t += 31 * 60_000; // past the 30 minute stale time of every content table
    const live = await reads.eventContent('a');
    expect(live.get().refreshing).toBe(true);
    await live.done();
    for (const f of Object.values(contentRepo)) expect(f).toHaveBeenCalledTimes(2);
  });

  it('event content: the refresh button is refused inside the minimum interval, with no request', async () => {
    const { reads, lifecycle, contentRepo, clock } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.eventContent('a')).done();
    clock.t += 10_000;
    const refused = await reads.refreshEventContent('a');
    expect(refused.nextRefreshAllowedAt).not.toBeNull();
    for (const f of Object.values(contentRepo)) expect(f).toHaveBeenCalledTimes(1);
    clock.t += 21_000;
    const accepted = await reads.refreshEventContent('a');
    expect(accepted.lastRefreshedAt).toBe(clock.t); // a real refresh: the next one is refused again
    expect(accepted.nextRefreshAllowedAt).toBe(clock.t + 30_000);
    for (const f of Object.values(contentRepo)) expect(f).toHaveBeenCalledTimes(2);
  });

  it('event content: a table with an error reports it and still returns what is stored', async () => {
    const { reads, lifecycle, contentRepo, clock } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.eventContent('a')).done();
    clock.t += 31_000;
    contentRepo.listVenues.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.generic' } as never);
    const r = await reads.refreshEventContent('a');
    expect(r.error).toBe('content.error.generic');
    expect(r.data.venues).toHaveLength(1);
  });

  it('event content of a removed event is gone from the device', async () => {
    const { reads, lifecycle, state, clock } = await setup();
    await lifecycle.bindUser('u1');
    await (await reads.myEvents()).done();
    await (await reads.eventContent('a')).done();
    clock.t += 31_000;
    state.events = [];
    await reads.refreshMyEvents();
    state.online = false;
    expect((await reads.eventContent('a')).get().data.venues).toEqual([]);
  });
});
