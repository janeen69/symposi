import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { ActiveEventStore, CONTENT_REPOSITORY, EMPTY_CONTENT, EMPTY_SCHEDULE, FEEDBACK_REPOSITORY, NETWORK, SCHEDULE_REPOSITORY, SessionStore } from '@symposi/angular-core';
import type { Schedule } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { ListsEditPage } from './lists.page';
import { SessionEditPage } from './session-edit.page';
import { SessionsListPage } from './sessions-list.page';
import { SpeakersEditPage } from './speakers.page';

const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const track = (id: string, name: string, sortOrder = 0) => ({ ...base, id, name, sortOrder });
const room = (id: string, name: string, venueId: string | null = null, sortOrder = 0) => ({ ...base, id, name, venueId, sortOrder });
const speaker = (id: string, name: string, o: { bioMd?: string | null; isPublished?: boolean; jobTitle?: string | null; company?: string | null } = {}) => ({ ...base, id, name, jobTitle: o.jobTitle ?? null, company: o.company ?? null, bioMd: o.bioMd ?? null, isPublished: o.isPublished ?? false });
const session = (id: string, title: string, startAt: string, o: { endAt?: string; isPublished?: boolean; roomId?: string | null; trackId?: string | null; abstractMd?: string | null } = {}) =>
  ({ ...base, id, title, abstractMd: o.abstractMd ?? null, startAt, endAt: o.endAt ?? new Date(Date.parse(startAt) + 3_600_000).toISOString(), roomId: o.roomId ?? null, trackId: o.trackId ?? null, sessionTypeId: null, feedbackCode: 'K7M2P', isPublished: o.isPublished ?? false });
const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';

type Options = { schedule?: Partial<Schedule>; venues?: { id: string; name: string }[]; roles?: string[]; online?: boolean; params?: Record<string, string>; timezone?: string };

async function setup<T>(component: Type<T>, options: Options = {}) {
  const state = { schedule: { ...EMPTY_SCHEDULE, ...options.schedule } as Schedule, online: options.online ?? true };
  const ok = <V>(value: V) => vi.fn(async (..._a: unknown[]) => ({ ok: true as const, value }));
  const repo = {
    listSchedule: vi.fn(async () => ({ ok: true as const, value: state.schedule })),
    createTrack: ok({ id: 'new' }), updateTrack: ok({}), deleteTrack: ok({ removed: true }),
    createRoom: ok({ id: 'new' }), updateRoom: ok({}), deleteRoom: ok({ removed: true }),
    createSessionType: ok({ id: 'new' }), updateSessionType: ok({}), deleteSessionType: ok({ removed: true }),
    createSpeaker: ok({ id: 'new' }), updateSpeaker: ok({}), deleteSpeaker: ok({ removed: true }),
    createSession: ok({ id: 'new-session' }), updateSession: ok({}), deleteSession: ok({ removed: true }),
    setSessionSpeakers: ok({ count: 0 }), setPublished: ok({}), reorder: ok({ updated: 2 }),
  };
  const feedbackRepo = { regenerateCode: vi.fn(async (_id: string) => ({ ok: true as const, value: { feedbackCode: 'NEW22' } }) as { ok: true; value: { feedbackCode: string } } | { ok: false; labelKey: string }) };
  const content = { ...EMPTY_CONTENT, venues: (options.venues ?? []).map((v) => ({ ...base, ...v, address: null, notesMd: null, isPublished: true })) };
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: SCHEDULE_REPOSITORY, useValue: repo },
      { provide: FEEDBACK_REPOSITORY, useValue: feedbackRepo },
      { provide: CONTENT_REPOSITORY, useValue: { listContent: vi.fn(async () => ({ ok: true as const, value: content })) } },
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: () => () => undefined } },
      { provide: SessionStore, useValue: { memberships: () => [{ eventId: 'a', roles: options.roles ?? ['organiser_editor'] }] } },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(options.params ?? {}) } } },
    ],
  });
  TestBed.inject(ActiveEventStore).resolution.set({
    kind: 'found',
    labels: createEventLabelResolver('a', []),
    event: { id: 'a', organisationId: 'o', slug: 'a', name: 'A', status: 'live', startDate: '', endDate: '', timezone: options.timezone ?? 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 },
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture: ComponentFixture<T> = TestBed.createComponent(component);
  const host = fixture.nativeElement as HTMLElement;
  const settle = async () => { for (let i = 0; i < 8; i++) { fixture.detectChanges(); await fixture.whenStable(); await Promise.resolve(); } };
  await settle();
  const all = (id: string) => Array.from(host.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const one = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = async (id: string, value: string) => {
    const el = one(id) as HTMLInputElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await settle();
  };
  const choose = async (id: string, value: string) => {
    const el = one(id) as HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event('change'));
    await settle();
  };
  const click = async (el: HTMLElement | null) => { el?.click(); await settle(); };
  const submit = async () => { const form = host.querySelector('form') as HTMLFormElement; form.dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  return { repo, feedbackRepo, state, host, settle, all, one, type, choose, click, submit, navigate };
}
const texts = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());

describe('schedule lists screen', () => {
  const schedule = { tracks: [track('t2', 'Beta', 2), track('t1', 'Alpha', 1)], rooms: [room('r1', 'Hall A', 'v1')], sessionTypes: [], sessions: [session('s1', 'Talk', '2027-06-01T09:00:00Z', { trackId: 't1' }), session('s2', 'Talk 2', '2027-06-01T10:00:00Z', { trackId: 't1' })] };

  it('shows the three lists in order, with the venue of a room, and the empty state', async () => {
    const t = await setup(ListsEditPage, { schedule, venues: [{ id: 'v1', name: 'Main building' }] });
    expect(texts(t.all('row-name'))).toEqual(['Alpha', 'Beta', 'Hall A']);
    expect(t.one('row-venue')?.textContent).toBe('Main building');
    expect(t.host.querySelector('[data-testid="section-session_type"] [data-testid="empty"]')).not.toBeNull();
  });

  it('creates a track, and a double submit sends one request', async () => {
    const t = await setup(ListsEditPage, { schedule });
    await t.click(t.one('new-track'));
    await t.type('field-name', 'Gamma');
    let release!: () => void;
    t.repo.createTrack.mockImplementationOnce(() => new Promise((r) => { release = () => r({ ok: true as const, value: { id: 'x' } }); }));
    await t.submit();
    await t.submit();
    release();
    await t.settle();
    expect(t.repo.createTrack).toHaveBeenCalledTimes(1);
    expect(t.repo.createTrack).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { name: 'Gamma' });
    expect(t.one('list-form')).toBeNull();
  });

  it('a room is saved with its venue', async () => {
    const t = await setup(ListsEditPage, { schedule, venues: [{ id: 'v1', name: 'Main building' }] });
    await t.click(t.one('new-room'));
    await t.type('field-name', 'Hall B');
    await t.choose('field-venue', 'v1');
    await t.submit();
    expect(t.repo.createRoom).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { name: 'Hall B', venueId: 'v1' });
  });

  it('a blank name shows its label key and saves nothing; a failed save keeps the text', async () => {
    const t = await setup(ListsEditPage, { schedule });
    await t.click(t.one('new-track'));
    await t.submit();
    expect(t.one('form-error')?.textContent).toContain('cannot be empty');
    expect(t.repo.createTrack).not.toHaveBeenCalled();
    await t.type('field-name', 'Alpha');
    t.repo.createTrack.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.duplicate' } as never);
    await t.submit();
    expect((t.one('field-name') as HTMLInputElement).value).toBe('Alpha');
    expect(t.one('editor-error')).not.toBeNull();
  });

  it('delete names how many sessions use the row; reorder sends the whole list', async () => {
    const t = await setup(ListsEditPage, { schedule });
    await t.click(t.host.querySelector('[data-testid="section-track"] [data-testid="delete"]') as HTMLElement);
    expect(t.one('confirm')?.textContent).toContain('2 sessions');
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteTrack).toHaveBeenCalledWith('t1');
    await t.click(t.host.querySelector('[data-testid="section-track"] [data-testid="move-down"]') as HTMLElement);
    expect(t.repo.reorder).toHaveBeenCalledWith('track', 'a', ['t2', 't1']);
  });

  it('shows names literally and hides every edit control from a viewer', async () => {
    const t = await setup(ListsEditPage, { schedule: { ...schedule, tracks: [track('t1', HOSTILE)] }, roles: ['organiser_viewer'] });
    expect(t.one('row-name')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
    for (const id of ['new-track', 'edit', 'delete', 'move-up']) expect(t.one(id)).toBeNull();
  });

  it('says offline and makes no request when the device is offline', async () => {
    const t = await setup(ListsEditPage, { online: false });
    expect(t.one('offline')?.textContent).toContain('offline');
    expect(t.repo.listSchedule).not.toHaveBeenCalled();
  });
});

describe('speakers screen', () => {
  const schedule = { speakers: [speaker('p1', 'Ada Lovelace', { bioMd: 'Wrote **notes**', isPublished: true, jobTitle: 'Analyst', company: 'Acme' }), speaker('p2', 'Bob')], sessions: [session('s1', 'Talk', '2027-06-01T09:00:00Z')], sessionSpeakers: [{ ...base, sessionId: 's1', speakerId: 'p1' }] };

  it('lists speakers with state and role, rendering the biography from the tree', async () => {
    const t = await setup(SpeakersEditPage, { schedule });
    expect(texts(t.all('speaker-name'))).toEqual(['Ada Lovelace', 'Bob']);
    expect(texts(t.all('speaker-state'))).toEqual(['Published', 'Draft']);
    expect(t.one('speaker-role')?.textContent).toBe('Analyst, Acme');
    expect(t.host.querySelector('strong strong, li strong:not([data-testid])')?.textContent).toBe('notes');
  });

  it('creates a speaker; empty optional fields are stored as null', async () => {
    const t = await setup(SpeakersEditPage, { schedule });
    await t.click(t.one('new-speaker'));
    await t.type('field-name', 'Cy');
    await t.submit();
    expect(t.repo.createSpeaker).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { name: 'Cy', jobTitle: null, company: null, bioMd: null });
  });

  it('shows the biography count and a preview, and keeps hostile text literal', async () => {
    const t = await setup(SpeakersEditPage, { schedule });
    await t.click(t.one('new-speaker'));
    await t.type('field-bio', HOSTILE);
    expect(t.one('bio-count')?.textContent).toContain(`${HOSTILE.length} of 5000`);
    expect(t.one('preview')?.querySelector('img, script')).toBeNull();
    expect(t.one('preview')?.textContent).toContain('<script>');
  });

  it('a blank name or an over-long biography saves nothing', async () => {
    const t = await setup(SpeakersEditPage, { schedule });
    await t.click(t.one('new-speaker'));
    await t.submit();
    expect(t.one('form-error')).not.toBeNull();
    await t.type('field-name', 'Cy');
    await t.type('field-bio', 'x'.repeat(5001));
    await t.submit();
    expect(t.one('form-error')).not.toBeNull();
    expect(t.repo.createSpeaker).not.toHaveBeenCalled();
  });

  it('delete names the sessions affected; publish toggles; a viewer sees no controls', async () => {
    const t = await setup(SpeakersEditPage, { schedule });
    await t.click(t.all('delete')[0]);
    expect(t.one('confirm')?.textContent).toContain('1 sessions');
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteSpeaker).toHaveBeenCalledWith('p1');
    await t.click(t.all('toggle-publish')[1]);
    expect(t.repo.setPublished).toHaveBeenCalledWith('speaker', 'p2', true);
    TestBed.resetTestingModule();
    const v = await setup(SpeakersEditPage, { schedule, roles: ['organiser_viewer'] });
    expect(texts(v.all('speaker-name'))).toEqual(['Ada Lovelace', 'Bob']);
    for (const id of ['new-speaker', 'edit', 'delete', 'toggle-publish']) expect(v.one(id)).toBeNull();
  });
});

describe('sessions list', () => {
  it('groups by the day in the event zone, in time order, drafts included, times in event time', async () => {
    const t = await setup(SessionsListPage, {
      timezone: 'Europe/London',
      schedule: { sessions: [
        session('s3', 'Late', '2027-06-02T08:00:00Z'),
        session('s2', 'Night owl', '2027-06-01T23:30:00Z', { isPublished: true }), // 00:30 on the 2nd in London
        session('s1', 'Early', '2027-06-01T08:00:00Z'),
      ] as never },
    });
    expect(t.all('day')).toHaveLength(2);
    expect(texts(t.all('session-title'))).toEqual(['Early', 'Night owl', 'Late']);
    expect(t.all('day')[0].querySelectorAll('[data-testid="session-row"]')).toHaveLength(1);
    expect(t.all('session-time')[0].textContent).toContain('09:00');
    expect(texts(t.all('session-state'))).toEqual(['Draft', 'Published', 'Draft']);
  });

  it('shows the empty state, the time zone, and publish / delete for an editor only', async () => {
    const t = await setup(SessionsListPage, { schedule: { sessions: [session('s1', 'A', '2027-06-01T08:00:00Z')] as never } });
    expect(t.one('time-zone')?.textContent).toContain('UTC');
    await t.click(t.one('toggle-publish'));
    expect(t.repo.setPublished).toHaveBeenCalledWith('session', 's1', true);
    await t.click(t.one('delete'));
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteSession).toHaveBeenCalledWith('s1');
    TestBed.resetTestingModule();
    const empty = await setup(SessionsListPage, { roles: ['organiser_viewer'] });
    expect(empty.one('empty')).not.toBeNull();
    expect(empty.one('new-session')).toBeNull();
  });

  it('shows hostile titles literally', async () => {
    const t = await setup(SessionsListPage, { schedule: { sessions: [session('s1', HOSTILE, '2027-06-01T08:00:00Z')] as never } });
    expect(t.one('session-title')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });
});

describe('session editor', () => {
  const lists = { tracks: [track('t1', 'Engineering')], rooms: [room('r1', 'Hall A')], speakers: [speaker('p1', 'Ada'), speaker('p2', 'Bob'), speaker('p3', 'Cy')] };
  const fill = async (t: Awaited<ReturnType<typeof setup>>, over: { title?: string; start?: string; end?: string } = {}) => {
    await t.type('field-title', over.title ?? 'Opening');
    await t.type('field-start', over.start ?? '2027-06-01T09:00');
    await t.type('field-end', over.end ?? '2027-06-01T10:00');
  };

  it('stores a London summer time as UTC, with only this event’s lists and no abstract as null', async () => {
    const t = await setup(SessionEditPage, { schedule: lists, timezone: 'Europe/London' });
    expect(texts(Array.from(t.one('field-room')!.querySelectorAll('option')))).toEqual(['None', 'Hall A']);
    await fill(t);
    await t.choose('field-room', 'r1');
    await t.choose('field-track', 't1');
    await t.submit();
    expect(t.repo.createSession).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, {
      title: 'Opening', abstractMd: null, startAt: '2027-06-01T08:00:00.000Z', endAt: '2027-06-01T09:00:00.000Z', roomId: 'r1', trackId: 't1', sessionTypeId: null,
    });
    expect(t.navigate).toHaveBeenCalled();
  });

  it('refuses an end before the start, a blank title and an invalid time, saving nothing', async () => {
    const t = await setup(SessionEditPage, { schedule: lists });
    await fill(t, { end: '2027-06-01T08:00' });
    await t.submit();
    expect(t.one('error-time')?.textContent).toContain('time');
    await fill(t, { title: '   ' });
    await t.submit();
    expect(t.one('error-title')).not.toBeNull();
    await fill(t, { start: '' });
    await t.submit();
    expect(t.one('error-time')).not.toBeNull();
    expect(t.repo.createSession).not.toHaveBeenCalled();
  });

  it('a time that does not exist in the zone is refused', async () => {
    const t = await setup(SessionEditPage, { schedule: lists, timezone: 'Europe/London' });
    await fill(t, { start: '2027-03-28T01:30', end: '2027-03-28T03:00' }); // clocks go forward at 01:00
    await t.submit();
    expect(t.one('error-time')).not.toBeNull();
    expect(t.repo.createSession).not.toHaveBeenCalled();
  });

  it('speakers are saved in the order shown here', async () => {
    const t = await setup(SessionEditPage, { schedule: lists });
    await fill(t);
    await t.choose('add-speaker', 'p2');
    await t.choose('add-speaker', 'p1');
    await t.choose('add-speaker', 'p3');
    await t.click(t.all('move-up')[2]); // p3 above p1
    await t.click(t.all('remove-speaker')[1]); // drop p1 ... order now p2, p3? (p2, p3, p1 -> remove index 1 = p3)
    await t.submit();
    const [, ids] = t.repo.setSessionSpeakers.mock.calls[0] as unknown as [string, string[]];
    expect(ids).toEqual(['p2', 'p1']);
    expect(t.repo.setSessionSpeakers.mock.calls[0][0]).toBe('new-session');
  });

  it('a failed save keeps what was typed; a failed speaker save keeps the session so another press does not create a second', async () => {
    const t = await setup(SessionEditPage, { schedule: lists });
    await fill(t);
    t.repo.createSession.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.not_allowed' } as never);
    await t.submit();
    expect((t.one('field-title') as HTMLInputElement).value).toBe('Opening');
    expect(t.navigate).not.toHaveBeenCalled();
    t.repo.setSessionSpeakers.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.generic' } as never);
    await t.choose('add-speaker', 'p1');
    t.state.schedule = { ...t.state.schedule, sessions: [session('new-session', 'Opening', '2027-06-01T09:00:00.000Z')] as never }; // what the re-read after a successful create finds
    await t.submit();
    expect(t.repo.createSession).toHaveBeenCalledTimes(2);
    await t.submit();
    expect(t.repo.createSession).toHaveBeenCalledTimes(2);
    expect(t.repo.updateSession).toHaveBeenCalledTimes(1);
  });

  it('opens an existing session in event time with its speakers, saves changes in place, and unpublishes', async () => {
    const t = await setup(SessionEditPage, {
      timezone: 'Europe/London', params: { id: 's1' },
      schedule: { ...lists, sessions: [session('s1', 'Keynote', '2027-06-01T08:00:00.000Z', { isPublished: true, roomId: 'r1', abstractMd: 'Hello' })] as never, sessionSpeakers: [{ ...base, sessionId: 's1', speakerId: 'p2', sortOrder: 0 }] as never },
    });
    expect((t.one('field-title') as HTMLInputElement).value).toBe('Keynote');
    expect((t.one('field-start') as HTMLInputElement).value).toBe('2027-06-01T09:00');
    expect((t.one('field-room') as HTMLSelectElement).value).toBe('r1');
    expect(texts(t.all('speaker-name'))).toEqual(['Bob']);
    await t.type('field-title', 'Keynote!');
    await t.submit();
    expect(t.repo.updateSession).toHaveBeenCalledWith('s1', expect.objectContaining({ title: 'Keynote!', startAt: '2027-06-01T08:00:00.000Z' }));
    expect(t.repo.setSessionSpeakers).not.toHaveBeenCalled();
    expect(t.one('saved')).not.toBeNull();
    await t.click(t.one('toggle-publish'));
    expect(t.repo.setPublished).toHaveBeenCalledWith('session', 's1', false);
  });

  it('deletes with confirmation and goes back', async () => {
    const t = await setup(SessionEditPage, { params: { id: 's1' }, schedule: { sessions: [session('s1', 'A', '2027-06-01T08:00:00Z')] as never } });
    await t.click(t.one('delete'));
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteSession).toHaveBeenCalledWith('s1');
    expect(t.navigate).toHaveBeenCalled();
  });

  it('another event’s id is not found', async () => {
    const t = await setup(SessionEditPage, { params: { id: 'elsewhere' }, schedule: { sessions: [session('s1', 'A', '2027-06-01T08:00:00Z')] as never } });
    expect(t.one('not-found')).not.toBeNull();
    expect(t.one('session-form')).toBeNull();
  });

  it('a viewer sees the fields but cannot change or save, and the abstract preview is literal', async () => {
    const t = await setup(SessionEditPage, {
      roles: ['organiser_viewer'], params: { id: 's1' },
      schedule: { sessions: [session('s1', 'A', '2027-06-01T08:00:00Z', { abstractMd: HOSTILE })] as never },
    });
    expect((t.one('field-title') as HTMLInputElement).disabled).toBe(true);
    for (const id of ['save', 'delete', 'toggle-publish', 'add-speaker']) expect(t.one(id)).toBeNull();
    expect(t.one('preview')?.querySelector('img, script')).toBeNull();
  });

  it('shows the session’s feedback code, and an editor can renew it (the list is read again, typed text stays)', async () => {
    const t = await setup(SessionEditPage, { schedule: { sessions: [session('s1', 'Keynote', '2027-06-01T08:00:00Z')] }, params: { id: 's1' } });
    expect(t.one('feedback-code')?.textContent).toBe('K7M2P');
    await t.type('field-title', 'Typed but not saved');
    t.state.schedule = { ...t.state.schedule, sessions: [{ ...t.state.schedule.sessions[0], feedbackCode: 'NEW22' }] };
    await t.click(t.one('renew-code'));
    expect(t.feedbackRepo.regenerateCode).toHaveBeenCalledWith('s1');
    expect(t.one('feedback-code')?.textContent).toBe('NEW22');
    expect(t.one('code-renewed')).not.toBeNull();
    expect((t.one('field-title') as HTMLInputElement).value).toBe('Typed but not saved');
  });

  it('a failed renewal shows its label key and keeps the old code', async () => {
    const t = await setup(SessionEditPage, { schedule: { sessions: [session('s1', 'Keynote', '2027-06-01T08:00:00Z')] }, params: { id: 's1' } });
    t.feedbackRepo.regenerateCode.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.not_allowed' });
    await t.click(t.one('renew-code'));
    expect(t.one('code-error')).not.toBeNull();
    expect(t.one('feedback-code')?.textContent).toBe('K7M2P');
  });

  it('a viewer sees the code but has no renew control; a new session has no code yet', async () => {
    const viewer = await setup(SessionEditPage, { schedule: { sessions: [session('s1', 'Keynote', '2027-06-01T08:00:00Z')] }, params: { id: 's1' }, roles: ['organiser_viewer'] });
    expect(viewer.one('feedback-code')?.textContent).toBe('K7M2P');
    expect(viewer.one('renew-code')).toBeNull();
    TestBed.resetTestingModule();
    const fresh = await setup(SessionEditPage);
    expect(fresh.one('feedback-code-section')).toBeNull();
  });

  it('says offline and reads nothing when the device is offline', async () => {
    const t = await setup(SessionEditPage, { online: false });
    expect(t.one('offline')).not.toBeNull();
    expect(t.repo.listSchedule).not.toHaveBeenCalled();
  });
});
