import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter, type ParamMap } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import { ActiveEventStore, CONTENT_REPOSITORY, EMPTY_CONTENT, EMPTY_SCHEDULE, EVENTS_REPOSITORY, FEEDBACK_REPOSITORY, NETWORK, SCHEDULE_REPOSITORY, SessionStore } from '@symposi/angular-core';
import type { FeedbackEntry, FeedbackSummary } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { FeedbackPage } from './feedback.page';

const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const session = (id: string, title: string, startAt: string) => ({ ...base, id, title, abstractMd: null, startAt, endAt: new Date(Date.parse(startAt) + 3_600_000).toISOString(), roomId: null, trackId: null, sessionTypeId: null, feedbackCode: 'K7M2P', isPublished: true });
const entry = (userId: string, name: string | null, rating: number, comment: string | null): FeedbackEntry => ({
  id: 's1', organisationId: 'o', eventId: 'a', sessionId: 's1', userId, authorName: name, rating, comment,
  submittedAt: '2027-06-01T08:30:00.000Z', createdAt: '2027-06-01T14:30:00.000Z', updatedAt: '2027-06-01T14:30:00.000Z',
});
const sessions = [session('s1', 'Keynote', '2027-06-01T08:00:00Z'), session('s2', 'Workshop', '2027-06-01T10:00:00Z')];

type Options = { failSummary?: boolean; failEntries?: boolean; summary?: FeedbackSummary[]; entries?: FeedbackEntry[]; roles?: string[]; sessionId?: string; timezone?: string; hours?: number };

async function setup(options: Options = {}) {
  const params = new BehaviorSubject<ParamMap>(convertToParamMap(options.sessionId ? { sessionId: options.sessionId } : {}));
  const feedback = {
    summary: vi.fn(async (_eventId: string) => (options.failSummary ? { ok: false as const, labelKey: 'content.error.generic' } : { ok: true as const, value: options.summary ?? [] }) as { ok: true; value: FeedbackSummary[] } | { ok: false; labelKey: string }),
    listForSession: vi.fn(async (_eventId: string, _sessionId: string) => (options.failEntries ? { ok: false as const, labelKey: 'content.error.generic' } : { ok: true as const, value: options.entries ?? [] }) as { ok: true; value: FeedbackEntry[] } | { ok: false; labelKey: string }),
  };
  const events = { setFeedbackWindow: vi.fn(async (_id: string, hours: number) => ({ ok: true as const, value: { feedbackWindowHours: hours } }) as { ok: true; value: { feedbackWindowHours: number } } | { ok: false; labelKey: string }) };
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: SCHEDULE_REPOSITORY, useValue: { listSchedule: vi.fn(async () => ({ ok: true as const, value: { ...EMPTY_SCHEDULE, sessions } })) } },
      { provide: CONTENT_REPOSITORY, useValue: { listContent: vi.fn(async () => ({ ok: true as const, value: EMPTY_CONTENT })) } },
      { provide: FEEDBACK_REPOSITORY, useValue: feedback },
      { provide: EVENTS_REPOSITORY, useValue: events },
      { provide: NETWORK, useValue: { isOnline: () => true, onOnline: () => () => undefined } },
      { provide: SessionStore, useValue: { memberships: () => [{ eventId: 'a', roles: options.roles ?? ['organiser_editor'] }] } },
      { provide: ActivatedRoute, useValue: { paramMap: params.asObservable(), parent: {} } },
    ],
  });
  TestBed.inject(ActiveEventStore).resolution.set({
    kind: 'found', labels: createEventLabelResolver('a', []),
    event: { id: 'a', organisationId: 'o', slug: 'a', name: 'A', status: 'live', startDate: '', endDate: '', timezone: options.timezone ?? 'Europe/London', primaryColour: null, accentColour: null, feedbackWindowHours: options.hours ?? 24 },
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture: ComponentFixture<FeedbackPage> = TestBed.createComponent(FeedbackPage);
  const host = fixture.nativeElement as HTMLElement;
  const settle = async () => { for (let i = 0; i < 8; i++) { fixture.detectChanges(); await fixture.whenStable(); await Promise.resolve(); } };
  await settle();
  const all = (id: string) => Array.from(host.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const one = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = async (id: string, value: string) => { const el = one(id) as HTMLInputElement; el.value = value; el.dispatchEvent(new Event('input')); await settle(); };
  const submit = async () => { (host.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  const click = async (el: HTMLElement | null) => { el?.click(); await settle(); };
  return { feedback, events, host, settle, all, one, type, submit, click, navigate, params };
}
const texts = (els: HTMLElement[]) => els.map((e) => e.textContent?.replace(/\s+/g, ' ').trim());

describe('feedback screen: summary', () => {
  it('lists the event’s sessions with the count and average of each, and the empty state for one with none', async () => {
    const t = await setup({ summary: [{ sessionId: 's1', count: 3, average: 4 }] });
    expect(t.feedback.summary).toHaveBeenCalledWith('a');
    const rows = t.all('feedback-row');
    expect(rows.length).toBe(2);
    expect(texts(rows)[0]).toContain('Keynote');
    expect(rows[0].querySelector('[data-testid="row-count"]')?.textContent).toBe('3');
    expect(rows[0].querySelector('[data-testid="row-average"]')?.textContent).toBe('4');
    expect(rows[1].querySelector('[data-testid="row-none"]')?.textContent).toContain('No feedback yet');
  });

  it('opens a session by navigating to its address', async () => {
    const t = await setup({ summary: [] });
    await t.click(t.all('open-session')[1]);
    expect(t.navigate.mock.calls[0][0]).toEqual(['feedback', 's2']);
  });

  it('shows a label key’s text, never raw text, when the summary cannot be read', async () => {
    const t = await setup({ failSummary: true });
    expect(t.one('feedback-load-error')?.textContent).toContain('could not be loaded');
    expect(t.all('feedback-row').every((r) => r.querySelector('[data-testid="row-none"]'))).toBe(true);
  });

  it('shows it too when a session’s entries cannot be read, without the empty state', async () => {
    const t = await setup({ sessionId: 's1', failEntries: true });
    expect(t.one('feedback-load-error')?.textContent).toContain('could not be loaded');
    expect(t.one('feedback-none')).toBeNull();
  });
});

describe('feedback screen: entries', () => {
  const entries = [entry('u1', 'Alice', 5, 'Great talk'), entry('u2', null, 2, null), entry('u3', 'Mallory', 1, HOSTILE)];

  it('shows who wrote each entry, the rating, the comment and both times in the event’s zone', async () => {
    const t = await setup({ sessionId: 's1', entries });
    expect(t.feedback.listForSession).toHaveBeenCalledWith('a', 's1');
    expect(t.one('detail-title')?.textContent).toBe('Keynote');
    expect(t.one('detail-zone')?.textContent).toContain('Europe/London');
    const rows = t.all('entry');
    expect(rows.length).toBe(3);
    expect(rows[0].querySelector('[data-testid="entry-author"]')?.textContent).toBe('Alice');
    expect(rows[0].querySelector('[data-testid="entry-rating"]')?.textContent).toContain('5 / 5');
    expect(rows[0].querySelector('[data-testid="entry-comment"]')?.textContent).toBe('Great talk');
    expect(rows[0].querySelector('[data-testid="entry-submitted"]')?.textContent).toContain('09:30'); // 08:30 UTC is 09:30 in London in June
    expect(rows[0].querySelector('[data-testid="entry-received"]')?.textContent).toContain('15:30');
  });

  it('an author without a readable name, and an entry without a comment, show their label keys', async () => {
    const t = await setup({ sessionId: 's1', entries });
    const second = t.all('entry')[1];
    expect(second.querySelector('[data-testid="entry-author"]')?.textContent).toBe('Name not available');
    expect(second.querySelector('[data-testid="entry-comment"]')?.textContent).toBe('No comment');
  });

  it('shows a comment containing markup as plain text', async () => {
    const t = await setup({ sessionId: 's1', entries });
    expect(t.all('entry')[2].querySelector('[data-testid="entry-comment"]')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('shows the empty state for a session with no entries, and goes back to the list', async () => {
    const t = await setup({ sessionId: 's2', entries: [] });
    expect(t.one('feedback-none')?.textContent).toContain('No feedback yet');
    await t.click(t.one('feedback-back'));
    expect(t.navigate.mock.calls[0][0]).toEqual(['feedback']);
  });

  it('an unknown session id shows the list, not another session’s entries', async () => {
    const t = await setup({ sessionId: 'nope', entries });
    expect(t.one('feedback-detail')).toBeNull();
    expect(t.all('feedback-row').length).toBe(2);
  });
});

describe('feedback screen: the window setting', () => {
  it('shows the event’s window and lets an editor save a new one', async () => {
    const t = await setup({ hours: 24 });
    expect((t.one('field-window') as HTMLInputElement).value).toBe('24');
    await t.type('field-window', '48');
    await t.submit();
    expect(t.events.setFeedbackWindow).toHaveBeenCalledWith('a', 48);
    expect(t.one('window-saved')).not.toBeNull();
    expect((t.one('field-window') as HTMLInputElement).value).toBe('48');
  });

  it('accepts 0 and 720', async () => {
    const t = await setup();
    await t.type('field-window', '0');
    await t.submit();
    await t.type('field-window', '720');
    await t.submit();
    expect(t.events.setFeedbackWindow.mock.calls.map((c) => c[1])).toEqual([0, 720]);
  });

  it('saves nothing for a negative, fractional, blank, non-numeric or too large value, and says why', async () => {
    const t = await setup();
    for (const bad of ['-1', '1.5', '', 'abc', '721']) {
      await t.type('field-window', bad);
      await t.submit();
      expect(t.one('error-window')?.textContent, bad).toContain('whole number of hours from 0 to 720');
    }
    expect(t.events.setFeedbackWindow).not.toHaveBeenCalled();
  });

  it('a refused save shows its label key and keeps what was typed', async () => {
    const t = await setup();
    t.events.setFeedbackWindow.mockResolvedValueOnce({ ok: false, labelKey: 'shell.error.not_allowed' });
    await t.type('field-window', '48');
    await t.submit();
    expect(t.one('error-window')).not.toBeNull();
    expect(t.one('window-saved')).toBeNull();
    expect((t.one('field-window') as HTMLInputElement).value).toBe('48');
  });

  it('a viewer sees the window but cannot change it', async () => {
    const t = await setup({ roles: ['organiser_viewer'], hours: 12 });
    expect((t.one('field-window') as HTMLInputElement).value).toBe('12');
    expect((t.one('field-window') as HTMLInputElement).disabled).toBe(true);
    expect(t.one('save-window')).toBeNull();
  });
});
