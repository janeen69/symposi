import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CACHED_READS, CACHE_LIFECYCLE, EVENTS_REPOSITORY, LABELS_REPOSITORY, NETWORK, SessionStore } from '@symposi/angular-core';
import { provideOffline } from './offline.providers';

const ev = (id: string, slug: string) => ({ id, organisationId: 'o1', slug, name: 'Event ' + id, status: 'live' as const, startDate: '2027-05-01', endDate: '2027-05-02', timezone: 'UTC', primaryColour: null, accentColour: null });

let n = 0;
async function setup(options: { online?: boolean; expired?: boolean } = {}) {
  // Loaded dynamically, like the app does: the lint rules forbid importing a lazy-loaded library statically.
  const { CacheDb, DexieStore } = await import('@symposi/offline');
  const clock = { t: 1_000_000, now() { return this.t; } };
  const state = { online: options.online ?? true, events: [ev('a', 'spring')], labels: [{ eventId: 'a', key: 'shell.events.title', value: 'Mine' }] };
  const expired = signal(options.expired ?? false);
  const listMine = vi.fn(async () => ({ ok: true as const, value: state.events }));
  const findBySlug = vi.fn();
  const listOverrides = vi.fn(async () => ({ ok: true as const, value: state.labels }));
  let onlineCallback: (() => void) | null = null;
  TestBed.configureTestingModule({
    providers: [
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: (cb: () => void) => { onlineCallback = cb; return () => undefined; } } },
      { provide: SessionStore, useValue: { userId: signal('u1'), expired } },
      { provide: EVENTS_REPOSITORY, useValue: { listMine, findBySlug } },
      { provide: LABELS_REPOSITORY, useValue: { listOverrides } },
      provideOffline({ clock, store: new DexieStore(new CacheDb(`attendee-test-${++n}`, { indexedDB: new IDBFactory(), IDBKeyRange })) }),
    ],
  });
  return { clock, state, expired, listMine, listOverrides, reads: TestBed.inject(CACHED_READS), lifecycle: TestBed.inject(CACHE_LIFECYCLE), reconnect: () => { state.online = true; onlineCallback?.(); } };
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
});
