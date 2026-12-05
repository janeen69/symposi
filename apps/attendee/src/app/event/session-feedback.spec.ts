import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { ActiveEventStore, CACHED_READS, FEEDBACK_WRITES, type CachedReads, type FeedbackWrites, type PendingFeedback } from '@symposi/angular-core';
import type { Session } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { SessionFeedbackComponent } from './session-feedback.component';

const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const session: Session = {
  id: 's1', organisationId: 'o', eventId: 'a', sortOrder: 0, isPublished: true, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z',
  title: 'Keynote', abstractMd: null, startAt: '2027-06-01T09:00:00.000Z', endAt: '2027-06-01T10:00:00.000Z', roomId: null, trackId: null, sessionTypeId: null, feedbackCode: 'K7M2P',
};
const event = (hours = 24) => ({ id: 'a', organisationId: 'o', slug: 'a', name: 'Summit', status: 'live' as const, startDate: '2027-06-01', endDate: '2027-06-02', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: hours });
const stored = (rating: number, comment: string | null = null) => ({ id: 's1', organisationId: 'o', eventId: 'a', sessionId: 's1', rating, comment, submittedAt: '2027-06-01T09:30:00.000Z', createdAt: '2027-06-01T09:30:01.000Z', updatedAt: '2027-06-01T09:30:01.000Z' });
const flush = async () => { for (let i = 0; i < 10; i++) { TestBed.tick(); await Promise.resolve(); } };

const BEFORE = '2027-06-01T08:00:00Z';
const DURING = '2027-06-01T09:30:00Z';
const AFTER_WINDOW = '2027-06-02T10:00:01Z';

async function setup(options: { now?: string; own?: ReturnType<typeof stored>; hours?: number; session?: Partial<Session> } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(options.now ?? DURING));
  const rows = options.own ? [options.own] : [];
  const live = { get: () => ({ data: rows }), subscribe: () => () => undefined, done: async () => ({ data: rows }) };
  const reads = { feedback: vi.fn(async (_id: string) => live) };
  let queue: PendingFeedback[] = [];
  const notify = new Set<() => void>();
  const refused = new Set<(eventId: string, sessionId: string) => void>();
  const writes: FeedbackWrites = {
    submit: vi.fn(async (input) => { queue = [{ sessionId: input.sessionId, rating: input.rating, comment: input.comment ?? null, submittedAt: input.submittedAt ?? '' }]; notify.forEach((n) => n()); }),
    pending: async () => queue,
    subscribe: (l) => (notify.add(l), () => notify.delete(l)),
    onRefused: (l) => (refused.add(l), () => refused.delete(l)),
  };
  TestBed.configureTestingModule({ providers: [provideIonicAngular(), { provide: CACHED_READS, useValue: reads as unknown as CachedReads }, { provide: FEEDBACK_WRITES, useValue: writes }] });
  const active = TestBed.inject(ActiveEventStore);
  active.resolution.set({ kind: 'found', event: event(options.hours), labels: createEventLabelResolver('a', []) });
  await flush();
  const fixture = TestBed.createComponent(SessionFeedbackComponent);
  fixture.componentRef.setInput('session', { ...session, ...options.session });
  const host = fixture.nativeElement as HTMLElement;
  const settle = async () => { for (let i = 0; i < 4; i++) { fixture.detectChanges(); await fixture.whenStable(); await flush(); } };
  await settle();
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = async (id: string, value: string) => { const el = q(id) as HTMLInputElement | HTMLTextAreaElement; el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); await settle(); };
  const click = async (id: string) => { q(id)!.click(); await settle(); };
  const submit = async (id: string) => { q(id)!.dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  return { host, q, type, click, submit, settle, writes, refused, active };
}

afterEach(() => vi.useRealTimers());

describe('session feedback', () => {
  it('offers nothing before the session starts', async () => {
    const t = await setup({ now: BEFORE });
    expect(t.host.textContent?.trim()).toBe('');
    expect(t.q('feedback-open')).toBeNull();
  });

  it('asks for the code first; a wrong code never opens the form', async () => {
    const t = await setup();
    await t.click('feedback-open');
    expect(t.q('feedback-form')).toBeNull();
    await t.type('feedback-code', 'WRONG');
    await t.submit('feedback-code-form');
    expect(t.q('feedback-code-wrong')?.textContent).toContain('not right');
    expect(t.q('feedback-form')).toBeNull();
  });

  it('opens the form for the right code, in any case and with spaces, without a request', async () => {
    const t = await setup();
    await t.click('feedback-open');
    await t.type('feedback-code', ' k7 m2-p ');
    await t.submit('feedback-code-form');
    expect(t.q('feedback-code-wrong')).toBeNull();
    expect(t.q('feedback-form')).not.toBeNull();
    expect(t.q('feedback-notice')?.textContent).toContain('organisers of this event can see your name');
    expect(t.writes.submit).not.toHaveBeenCalled();
  });

  it('refuses a submission without a rating and queues nothing', async () => {
    const t = await setup();
    await t.click('feedback-open');
    await t.type('feedback-code', 'K7M2P');
    await t.submit('feedback-code-form');
    await t.submit('feedback-form');
    expect(t.q('feedback-problem')?.textContent).toContain('Choose a rating');
    expect(t.writes.submit).not.toHaveBeenCalled();
  });

  it('submits a rating and comment at once, shows it as pending, and closes the form', async () => {
    const t = await setup();
    await t.click('feedback-open');
    await t.type('feedback-code', 'K7M2P');
    await t.submit('feedback-code-form');
    await t.click('feedback-rating-4');
    await t.type('feedback-comment', 'Really good');
    expect(t.q('feedback-count')?.textContent).toContain('11 of 2000');
    await t.submit('feedback-form');
    expect(t.writes.submit).toHaveBeenCalledWith(expect.objectContaining({ organisationId: 'o', eventId: 'a', sessionId: 's1', rating: 4, comment: 'Really good' }));
    expect(t.q('feedback-form')).toBeNull();
    expect(t.q('feedback-sent')).not.toBeNull();
    expect(t.q('feedback-pending')?.textContent).toContain('back online');
    expect(t.q('feedback-mine-rating')?.textContent).toContain('4 out of 5');
    expect(t.q('feedback-mine-comment')?.textContent).toBe('Really good');
  });

  it('someone who has answered opens the form pre-filled, with no code step, and a new answer replaces the old', async () => {
    const t = await setup({ own: stored(2, 'Meh') });
    expect(t.q('feedback-mine-rating')?.textContent).toContain('2 out of 5');
    await t.click('feedback-open');
    expect(t.q('feedback-code-form')).toBeNull();
    expect((t.q('feedback-rating-2') as HTMLInputElement).checked).toBe(true);
    expect((t.q('feedback-comment') as HTMLTextAreaElement).value).toBe('Meh');
    await t.click('feedback-rating-5');
    await t.submit('feedback-form');
    expect(t.writes.submit).toHaveBeenCalledWith(expect.objectContaining({ rating: 5, comment: 'Meh' }));
    expect(t.q('feedback-mine-rating')?.textContent).toContain('5 out of 5');
  });

  it('is available on the last second of the window and closed after it', async () => {
    const open = await setup({ now: '2027-06-02T10:00:00Z' });
    expect(open.q('feedback-open')).not.toBeNull();
    TestBed.resetTestingModule();
    const closed = await setup({ now: AFTER_WINDOW });
    expect(closed.q('feedback-closed')?.textContent).toContain('closed');
    expect(closed.q('feedback-open')).toBeNull();
  });

  it('follows the event’s window: 0 hours closes at the end of the session', async () => {
    const t = await setup({ now: '2027-06-01T10:00:01Z', hours: 0 });
    expect(t.q('feedback-closed')).not.toBeNull();
    expect(t.q('feedback-open')).toBeNull();
  });

  it('after the window it shows the person’s own feedback read-only', async () => {
    const t = await setup({ now: AFTER_WINDOW, own: stored(3, HOSTILE) });
    expect(t.q('feedback-mine-rating')?.textContent).toContain('3 out of 5');
    expect(t.q('feedback-open')).toBeNull();
    expect(t.q('feedback-form')).toBeNull();
    expect(t.q('feedback-mine-comment')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('closes while the screen is open when the window ends', async () => {
    const t = await setup({ now: '2027-06-02T09:59:50Z' });
    expect(t.q('feedback-open')).not.toBeNull();
    vi.setSystemTime(new Date(AFTER_WINDOW));
    await t.click('feedback-open'); // pressing the entry re-reads the clock
    expect(t.q('feedback-closed')).not.toBeNull();
    expect(t.q('feedback-code-form')).toBeNull();
  });

  it('says so when the session’s code is not in the cache yet, and offers no form', async () => {
    const t = await setup({ session: { feedbackCode: '' } });
    expect(t.q('feedback-code-unavailable')?.textContent).toContain('not available yet');
    expect(t.q('feedback-open')).toBeNull();
    expect(t.q('feedback-form')).toBeNull();
  });

  it('works with no network at all: the gate and the form need nothing from the server', async () => {
    const t = await setup();
    await t.click('feedback-open');
    await t.type('feedback-code', 'K7M2P');
    await t.submit('feedback-code-form');
    expect(t.q('feedback-form')).not.toBeNull();
  });

  it('shows plain text for a comment containing markup', async () => {
    const t = await setup({ own: stored(4, HOSTILE) });
    expect(t.q('feedback-mine-comment')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('shows the label key’s text when the server refused a submission for good', async () => {
    const t = await setup();
    await t.click('feedback-open');
    await t.type('feedback-code', 'K7M2P');
    await t.submit('feedback-code-form');
    await t.click('feedback-rating-3');
    await t.submit('feedback-form');
    t.refused.forEach((l) => l('a', 's1'));
    await t.settle();
    expect(t.q('feedback-error')?.textContent).toContain('could not be sent');
  });

  it('uses the event’s own wording when it has overrides', async () => {
    const t = await setup();
    t.active.resolution.set({ kind: 'found', event: event(), labels: createEventLabelResolver('a', [{ eventId: 'a', key: 'feedback.open', value: 'Rate this talk' }]) });
    await t.settle();
    expect(t.q('feedback-open')?.textContent).toBe('Rate this talk');
  });
});
