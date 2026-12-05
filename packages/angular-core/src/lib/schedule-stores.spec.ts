import { TestBed } from '@angular/core/testing';
import type { Schedule } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, EMPTY_SCHEDULE, combineSchedule, mergeSchedule, type CachedReads, type LiveSchedule, type ScheduleResult } from './cached-reads';
import { NETWORK } from './network';
import { ScheduleEditorStore } from './schedule-editor';
import { ScheduleStore } from './schedule-store';
import { SCHEDULE_REPOSITORY } from './symposi';

const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const session = (id: string, title: string, startAt: string, over: object = {}) => ({ ...base, id, title, abstractMd: null, startAt, endAt: startAt, roomId: null, trackId: null, sessionTypeId: null, feedbackCode: 'K7M2P', isPublished: true, ...over });
const event = (id: string) => ({ id, organisationId: 'o', slug: id, name: id, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const open = (store: ActiveEventStore, id: string) => store.resolution.set({ kind: 'found', event: event(id), labels: createEventLabelResolver(id, []) });
const flush = async () => { for (let i = 0; i < 6; i++) { TestBed.tick(); await Promise.resolve(); } };
const sched = (over: Partial<Schedule> = {}): Schedule => ({ ...EMPTY_SCHEDULE, ...over });
const result = (data: Schedule, over: Partial<ScheduleResult> = {}): ScheduleResult => ({ data, refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null, ...over });

describe('ScheduleStore', () => {
  function setup() {
    const listeners = new Set<(v: ScheduleResult) => void>();
    let current = result(sched({ sessions: [session('s1', 'Opening', '2027-06-01T08:00:00Z')] as never }));
    const live: LiveSchedule = { get: () => current, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), done: async () => current };
    const reads = { schedule: vi.fn(async (_id: string) => live), refreshSchedule: vi.fn(async (_id: string) => current) };
    TestBed.configureTestingModule({ providers: [{ provide: CACHED_READS, useValue: reads as unknown as CachedReads }] });
    const active = TestBed.inject(ActiveEventStore);
    open(active, 'a');
    return { reads, active, push: (v: ScheduleResult) => { current = v; listeners.forEach((l) => l(v)); }, store: TestBed.inject(ScheduleStore) };
  }

  it('shows the stored schedule of the open event, then follows a refresh', async () => {
    const { store, push, reads } = setup();
    await flush();
    expect(reads.schedule).toHaveBeenCalledWith('a');
    expect(store.state()).toBe('ready');
    expect(store.schedule().sessions.map((s) => s.title)).toEqual(['Opening']);
    push(result(sched({ sessions: [session('s2', 'Keynote', '2027-06-01T09:00:00Z')] as never })));
    expect(store.schedule().sessions.map((s) => s.title)).toEqual(['Keynote']);
  });

  it('empties at once when another event opens and reads the new one', async () => {
    const { store, active, reads } = setup();
    await flush();
    active.clear();
    await flush();
    expect(store.schedule().sessions).toEqual([]);
    expect(store.state()).toBe('loading');
    open(active, 'b');
    await flush();
    expect(reads.schedule).toHaveBeenLastCalledWith('b');
  });

  it('ignores an answer for an event that is no longer open, from a read or a refresh', async () => {
    const { store, active, reads } = setup();
    await flush();
    let lateRead!: (l: LiveSchedule) => void;
    reads.schedule.mockImplementationOnce(() => new Promise((r) => { lateRead = r; }));
    open(active, 'b');
    await flush();
    active.clear();
    await flush();
    lateRead({ get: () => result(sched({ sessions: [session('x', 'Late', '2027-06-01T08:00:00Z')] as never })), subscribe: () => () => undefined, done: async () => result(sched()) });
    await flush();
    expect(store.schedule().sessions).toEqual([]);

    open(active, 'a');
    await flush();
    let lateRefresh!: (r: ScheduleResult) => void;
    reads.refreshSchedule.mockImplementationOnce(() => new Promise((r) => { lateRefresh = r; }));
    const pending = store.refresh();
    active.clear();
    await flush();
    lateRefresh(result(sched({ sessions: [session('y', 'Late refresh', '2027-06-01T08:00:00Z')] as never })));
    await pending;
    expect(store.schedule().sessions).toEqual([]);
  });

  it('says offline, stale or failed from the result flags', async () => {
    const { store, push } = setup();
    await flush();
    push(result(sched(), { offline: true }));
    expect(store.stale()).toBe(true);
    push(result(sched(), { error: 'content.error.generic' }));
    expect(store.failed()).toBe(true);
    push(result(sched(), { lastRefreshedAt: null, offline: true }));
    expect(store.state()).toBe('offline');
    push(result(sched(), { lastRefreshedAt: null, error: 'content.error.generic' }));
    expect(store.state()).toBe('error');
  });
});

describe('the six schedule tables as one result', () => {
  const r = (over: Partial<ScheduleResult> = {}) => result(sched(), over) as never;
  const parts = (over: object = {}) => ({ tracks: r(), rooms: r(), sessionTypes: r(), speakers: r(), sessions: r(), sessionSpeakers: r(), ...over });

  it('is refreshing if any table is, uses the oldest refresh time and the first error', () => {
    const m = mergeSchedule(parts({ rooms: r({ refreshing: true, lastRefreshedAt: 5 }), speakers: r({ error: 'content.error.generic' }) }));
    expect(m).toMatchObject({ refreshing: true, lastRefreshedAt: 1, error: 'content.error.generic' });
  });

  it('has no refresh time until every table has loaded once, and refuses a refresh only when all would', () => {
    expect(mergeSchedule(parts({ sessions: r({ lastRefreshedAt: null }) })).lastRefreshedAt).toBeNull();
    expect(mergeSchedule(parts({ tracks: r({ nextRefreshAllowedAt: 9 }) })).nextRefreshAllowedAt).toBeNull();
    const all = { ...parts() };
    for (const k of Object.keys(all)) (all as Record<string, unknown>)[k] = r({ nextRefreshAllowedAt: 9 });
    expect(mergeSchedule(all as never).nextRefreshAllowedAt).toBe(9);
  });

  it('notifies on a change in any table and finishes when all have', async () => {
    const ls = new Set<() => void>();
    const live = (data: unknown[] = []) => ({ get: () => result(sched()) as never, subscribe: (l: () => void) => (ls.add(l), () => ls.delete(l)), done: async () => result(sched()) as never, data });
    const lives = { tracks: live(), rooms: live(), sessionTypes: live(), speakers: live(), sessions: live(), sessionSpeakers: live() };
    const combined = combineSchedule(lives as never);
    const seen = vi.fn();
    const off = combined.subscribe(seen);
    ls.forEach((l) => l());
    expect(seen).toHaveBeenCalledTimes(6);
    off();
    expect(ls.size).toBe(0);
    expect((await combined.done()).lastRefreshedAt).toBe(1);
  });
});

describe('the default schedule reads (no cache, as in manage)', () => {
  function setup(online: boolean, listSchedule: () => Promise<unknown>) {
    TestBed.configureTestingModule({ providers: [
      { provide: SCHEDULE_REPOSITORY, useValue: { listSchedule } },
      { provide: NETWORK, useValue: { isOnline: () => online, onOnline: () => () => undefined } },
    ] });
    return TestBed.inject(CACHED_READS);
  }

  it('asks once and remembers nothing', async () => {
    const list = vi.fn(async () => ({ ok: true, value: sched({ tracks: [{ ...base, id: 't', name: 'T' }] }) }));
    const reads = setup(true, list);
    const got = (await reads.schedule('a')).get();
    expect(got.data.tracks).toHaveLength(1);
    expect(got.lastRefreshedAt).not.toBeNull();
    expect((await reads.refreshSchedule('a')).data.tracks).toHaveLength(1);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('makes no request offline, and reports a failed read by its label key', async () => {
    const list = vi.fn();
    expect((await setup(false, list).schedule('a')).get()).toMatchObject({ offline: true, lastRefreshedAt: null });
    expect(list).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const failing = setup(true, async () => ({ ok: false, labelKey: 'content.error.generic' }));
    expect((await failing.refreshSchedule('a'))).toMatchObject({ error: 'content.error.generic', lastRefreshedAt: null });
  });
});

describe('ScheduleEditorStore', () => {
  function setup(options: { online?: boolean } = {}) {
    const state = { data: sched({ sessions: [session('s2', 'B', '2027-06-01T10:00:00Z'), session('s1', 'A', '2027-06-01T09:00:00Z')] as never, speakers: [{ ...base, id: 'p1', name: 'Ada', jobTitle: null, company: null, bioMd: null, isPublished: false }] as never, sessionSpeakers: [{ ...base, sessionId: 's1', speakerId: 'p1', sortOrder: 0 }] as never }), online: options.online ?? true };
    const ok = <T>(value: T) => vi.fn(async (..._a: unknown[]) => ({ ok: true as const, value }));
    const repo = {
      listSchedule: vi.fn(async () => ({ ok: true as const, value: state.data })),
      createTrack: ok({}), updateTrack: ok({}), deleteTrack: ok({ removed: true }), deleteSpeaker: ok({ removed: true }),
      createSession: ok({}), updateSession: ok({}), setSessionSpeakers: ok({ count: 1 }), setPublished: ok({}), reorder: ok({ updated: 2 }),
    };
    TestBed.configureTestingModule({ providers: [
      { provide: SCHEDULE_REPOSITORY, useValue: repo },
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: () => () => undefined } },
    ] });
    const active = TestBed.inject(ActiveEventStore);
    open(active, 'a');
    return { repo, state, active, store: TestBed.inject(ScheduleEditorStore) };
  }

  it('loads every row of the open event: sessions in time order, a session’s speakers in their order', async () => {
    const { store } = setup();
    await flush();
    expect(store.state()).toBe('ready');
    expect(store.sessions().map((s) => s.id)).toEqual(['s1', 's2']);
    expect(store.speakersOf('s1').map((s) => s.name)).toEqual(['Ada']);
    expect(store.speakersOf('s2')).toEqual([]);
  });

  it('a successful write reads again; a refusal reports its label key and changes nothing', async () => {
    const { store, repo } = setup();
    await flush();
    expect((await store.createTrack({ name: 'T' })).ok).toBe(true);
    expect(repo.createTrack).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { name: 'T' });
    expect(repo.listSchedule).toHaveBeenCalledTimes(2);
    repo.updateTrack.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.duplicate' } as never);
    expect(await store.updateTrack('t', { name: 'T' })).toEqual({ ok: false, labelKey: 'content.error.duplicate' });
    expect(store.error()).toBe('content.error.duplicate');
    expect(repo.listSchedule).toHaveBeenCalledTimes(2);
    await store.createTrack({ name: 'U' });
    expect(store.error()).toBeNull();
  });

  it('a double press sends one request', async () => {
    const { store, repo } = setup();
    await flush();
    let release!: () => void;
    repo.setSessionSpeakers.mockImplementationOnce(() => new Promise((r) => { release = () => r({ ok: true as const, value: { count: 1 } }); }));
    const first = store.setSessionSpeakers('s1', ['p1']);
    const second = store.setSessionSpeakers('s1', ['p1']);
    expect(store.busy()).toBe(true);
    release();
    expect(await first).toBe(await second);
    expect(repo.setSessionSpeakers).toHaveBeenCalledTimes(1);
    expect(store.busy()).toBe(false);
  });

  it('makes no request offline, and is offline when the first read cannot run', async () => {
    const { store, repo, state } = setup();
    await flush();
    state.online = false;
    expect(await store.setPublished('session', 's1', true)).toEqual({ ok: false, labelKey: 'shell.offline.title' });
    expect(repo.setPublished).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const off = setup({ online: false });
    await flush();
    expect(off.store.state()).toBe('offline');
    expect(off.repo.listSchedule).not.toHaveBeenCalled();
  });

  it('removes by kind and reorders with the full list of ids', async () => {
    const { store, repo } = setup();
    await flush();
    await store.remove('track', 't1');
    expect(repo.deleteTrack).toHaveBeenCalledWith('t1');
    await store.remove('speaker', 'p1');
    expect(repo.deleteSpeaker).toHaveBeenCalledWith('p1');
    await store.reorder('track', ['b', 'a']);
    expect(repo.reorder).toHaveBeenCalledWith('track', 'a', ['b', 'a']);
  });

  it('empties when another event opens and ignores a late answer for one that closed', async () => {
    const { store, repo, active } = setup();
    await flush();
    let late!: (v: unknown) => void;
    repo.listSchedule.mockImplementationOnce(() => new Promise((r) => { late = r; }) as never);
    open(active, 'b');
    await flush();
    expect(store.sessions()).toEqual([]);
    active.clear();
    await flush();
    late({ ok: true, value: sched({ sessions: [session('x', 'Late', '2027-06-01T08:00:00Z')] as never }) });
    await flush();
    expect(store.sessions()).toEqual([]);
  });
});
