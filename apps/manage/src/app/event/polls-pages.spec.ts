import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { ActiveEventStore, EMPTY_SCHEDULE, NETWORK, POLLS_REPOSITORY, SCHEDULE_REPOSITORY, SessionStore } from '@symposi/angular-core';
import type { Poll, PollOption } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { PollEditPage } from './poll-edit.page';
import { PollsListPage } from './polls-list.page';

const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const NOW = Date.parse('2027-06-01T12:00:00Z');
const iso = (t: number) => new Date(t).toISOString();
const poll = (id: string, over: Partial<Poll> = {}): Poll => ({
  id, organisationId: 'o', eventId: 'a', sessionId: null, question: `Question ${id}`, status: 'draft', startAt: null, endAt: null, publishedAt: null,
  allowVoteChange: false, resultsVisibility: 'never', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', ...over,
});
const option = (pollId: string, id: string, sortOrder: number, label = `Answer ${id}`): PollOption => ({ id, organisationId: 'o', eventId: 'a', pollId, label, sortOrder });
const sched = { ...EMPTY_SCHEDULE, sessions: [{ id: 's1', organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '', updatedAt: '', title: 'Keynote', abstractMd: null, startAt: '2027-06-01T09:00:00Z', endAt: '2027-06-01T10:00:00Z', roomId: null, trackId: null, sessionTypeId: null, feedbackCode: 'K7M2P', isPublished: true }] };

type Options = { polls?: Poll[]; options?: PollOption[]; totals?: { optionId: string; votes: number }[]; roles?: string[]; online?: boolean; params?: Record<string, string> };

async function setup<T>(component: Type<T>, o: Options = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const state = { polls: o.polls ?? [], options: o.options ?? [] };
  const ok = <V>(value: V) => vi.fn(async (..._a: unknown[]) => ({ ok: true as const, value }));
  const repo = {
    list: vi.fn(async () => ({ ok: true as const, value: state.polls })),
    listOptions: vi.fn(async () => ({ ok: true as const, value: state.options })),
    results: vi.fn(async (_p: string) => ({ ok: true as const, value: o.totals ?? [] })),
    create: ok(poll('new')), update: ok(poll('p1')), setStatus: ok(poll('p1')), setOptions: ok([]), renameOption: ok({}), remove: ok({ removed: true }),
  };
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(), provideRouter([]),
      { provide: POLLS_REPOSITORY, useValue: repo },
      { provide: SCHEDULE_REPOSITORY, useValue: { listSchedule: vi.fn(async () => ({ ok: true as const, value: sched })) } },
      { provide: NETWORK, useValue: { isOnline: () => o.online ?? true, onOnline: () => () => undefined } },
      { provide: SessionStore, useValue: { memberships: () => [{ eventId: 'a', roles: o.roles ?? ['organiser_editor'] }] } },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(o.params ?? {}) } } },
    ],
  });
  TestBed.inject(ActiveEventStore).resolution.set({
    kind: 'found', labels: createEventLabelResolver('a', []),
    event: { id: 'a', organisationId: 'o', slug: 'a', name: 'A', status: 'live', startDate: '', endDate: '', timezone: 'Europe/London', primaryColour: null, accentColour: null, feedbackWindowHours: 24 },
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture: ComponentFixture<T> = TestBed.createComponent(component);
  const host = fixture.nativeElement as HTMLElement;
  const settle = async () => { for (let i = 0; i < 8; i++) { fixture.detectChanges(); await fixture.whenStable(); await Promise.resolve(); } };
  await settle();
  const all = (id: string) => Array.from(host.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const one = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const type = async (el: HTMLElement | null, value: string) => { (el as HTMLInputElement).value = value; el?.dispatchEvent(new Event('input')); await settle(); };
  const choose = async (id: string, value: string) => { const el = one(id) as HTMLSelectElement; el.value = value; el.dispatchEvent(new Event('change')); await settle(); };
  const click = async (el: HTMLElement | null) => { el?.click(); await settle(); };
  const submit = async () => { (host.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  return { repo, state, host, settle, all, one, type, choose, click, submit, navigate };
}
const text = (e: HTMLElement | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();

afterEach(() => vi.useRealTimers());

describe('polls list', () => {
  const polls = [poll('d'), poll('pub', { status: 'published', startAt: iso(NOW - 3_600_000) }), poll('old', { status: 'archived' })];

  it('lists every poll in every state and filters by state', async () => {
    const t = await setup(PollsListPage, { polls });
    expect(t.all('poll-row')).toHaveLength(3);
    await t.choose('state-filter', 'archived');
    expect(t.all('poll-row').map((r) => text(r.querySelector('[data-testid="poll-question"]')))).toEqual(['Question old']);
    expect(text(t.all('poll-status')[0])).toBe('Archived');
    await t.choose('state-filter', 'all');
    expect(t.all('poll-row')).toHaveLength(3);
  });

  it('shows markup in a question as text', async () => {
    const t = await setup(PollsListPage, { polls: [poll('p1', { question: HOSTILE })] });
    expect(text(t.one('poll-question'))).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('a viewer sees the list without the new-poll button', async () => {
    const t = await setup(PollsListPage, { polls, roles: ['organiser_viewer'] });
    expect(t.all('poll-row')).toHaveLength(3);
    expect(t.one('new-poll')).toBeNull();
  });

  it('shows the empty label', async () => {
    const t = await setup(PollsListPage, {});
    expect(text(t.one('empty'))).toBe('No polls yet.');
  });
});

describe('poll editor', () => {
  const draft = () => ({ polls: [poll('p1')], options: [option('p1', 'a', 0), option('p1', 'b', 1), option('p1', 'c', 2)], params: { id: 'p1' } });
  const published = (over: Partial<Poll> = {}) => ({ polls: [poll('p1', { status: 'published', publishedAt: iso(NOW - 7_200_000), ...over })], options: [option('p1', 'a', 0), option('p1', 'b', 1)], params: { id: 'p1' } });

  it('creates a draft with the answers in the shown order and goes back to the list', async () => {
    const t = await setup(PollEditPage);
    await t.type(t.one('field-question'), 'Best colour?');
    const [a1, a2] = t.all('answer-field');
    await t.type(a1, 'Red');
    await t.type(a2, 'Blue');
    await t.click(t.all('move-down')[0]);
    await t.submit();
    expect(t.repo.create).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, expect.objectContaining({ question: 'Best colour?', sessionId: null, startAt: null, endAt: null, allowVoteChange: false, resultsVisibility: 'never' }), ['Blue', 'Red']);
    expect(t.navigate).toHaveBeenCalled();
  });

  it('sends the times typed in the event zone as UTC, with the session link and the settings', async () => {
    const t = await setup(PollEditPage);
    await t.type(t.one('field-question'), 'Q');
    const [a1, a2] = t.all('answer-field');
    await t.type(a1, 'A');
    await t.type(a2, 'B');
    await t.choose('field-session', 's1');
    await t.type(t.one('field-start'), '2027-06-01T10:00'); // BST: 09:00Z
    await t.type(t.one('field-end'), '2027-06-01T11:30');
    (t.one('field-change') as HTMLInputElement).click();
    await t.choose('field-results', 'after_vote');
    await t.submit();
    expect(t.repo.create).toHaveBeenCalledWith(expect.anything(), { question: 'Q', sessionId: 's1', startAt: '2027-06-01T09:00:00.000Z', endAt: '2027-06-01T10:30:00.000Z', allowVoteChange: true, resultsVisibility: 'after_vote' }, ['A', 'B']);
  });

  it('refuses a blank question, a blank answer, one answer, and an end before the start, with a label and no request', async () => {
    const t = await setup(PollEditPage);
    await t.submit();
    expect(text(t.one('form-error'))).toBe('Enter a question.');
    await t.type(t.one('field-question'), 'Q');
    await t.submit();
    expect(text(t.one('form-error'))).toBe('Every answer needs some text.');
    const [a1, a2] = t.all('answer-field');
    await t.type(a1, 'A');
    await t.type(a2, 'B');
    await t.click(t.all('remove-answer')[1]);
    await t.submit();
    expect(text(t.one('form-error'))).toBe('A poll needs at least two answers.');
    await t.click(t.one('add-answer'));
    await t.type(t.all('answer-field')[1], 'B');
    await t.type(t.one('field-start'), '2027-06-01T12:00');
    await t.type(t.one('field-end'), '2027-06-01T11:00');
    await t.submit();
    expect(text(t.one('form-error'))).toBe('The closing time must be after the opening time.');
    expect(t.repo.create).not.toHaveBeenCalled();
  });

  it('keeps the typed text and shows the reason when a save fails', async () => {
    const t = await setup(PollEditPage);
    t.repo.create.mockResolvedValueOnce({ ok: false, labelKey: 'polls.manage.error.save' } as never);
    await t.type(t.one('field-question'), 'Q');
    await t.type(t.all('answer-field')[0], 'A');
    await t.type(t.all('answer-field')[1], 'B');
    await t.submit();
    expect(text(t.one('editor-error'))).toBe('The poll could not be saved.');
    expect((t.one('field-question') as HTMLInputElement).value).toBe('Q');
    expect(t.navigate).not.toHaveBeenCalled();
  });

  it('a draft’s answers can be added, removed and moved; saving replaces them in the order shown', async () => {
    const t = await setup(PollEditPage, draft());
    expect(t.all('answer-field').map((e) => (e as HTMLInputElement).value)).toEqual(['Answer a', 'Answer b', 'Answer c']);
    expect(t.one('options-locked')).toBeNull();
    await t.click(t.all('move-up')[2]);
    await t.submit();
    expect(t.repo.update).toHaveBeenCalledWith('p1', expect.objectContaining({ question: 'Question p1' }));
    expect(t.repo.setOptions).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), ['Answer a', 'Answer c', 'Answer b']);
  });

  it('after the first publish the answers are locked but their wording can be corrected', async () => {
    const t = await setup(PollEditPage, published());
    expect(text(t.one('options-locked'))).toContain('cannot be added, removed or reordered');
    expect(t.one('add-answer')).toBeNull();
    expect(t.one('remove-answer')).toBeNull();
    expect(t.one('move-up')).toBeNull();
    await t.type(t.all('answer-field')[1], 'Better B');
    await t.submit();
    expect(t.repo.setOptions).not.toHaveBeenCalled();
    expect(t.repo.renameOption).toHaveBeenCalledTimes(1);
    expect(t.repo.renameOption).toHaveBeenCalledWith('b', 'Better B');
    expect(text(t.one('saved'))).toBe('Poll saved.');
  });

  it('a poll that went back to draft stays locked', async () => {
    const t = await setup(PollEditPage, { ...published({ status: 'draft' }) });
    expect(t.one('options-locked')).not.toBeNull();
  });

  it('a viewer sees everything read-only, with no save, state or delete controls, and still sees the totals', async () => {
    const t = await setup(PollEditPage, { ...published(), roles: ['organiser_viewer'], totals: [{ optionId: 'a', votes: 2 }] });
    expect(t.one('save')).toBeNull();
    expect(t.all('state-move')).toHaveLength(0);
    expect(t.one('delete')).toBeNull();
    expect((t.one('field-question') as HTMLInputElement).disabled).toBe(true);
    expect(t.all('answer-field').every((e) => (e as HTMLInputElement).disabled)).toBe(true);
    expect(t.all('total-row')).toHaveLength(2);
  });

  it('shows the totals per answer and in all, labelled organiser-only, with no names', async () => {
    const t = await setup(PollEditPage, { ...published(), totals: [{ optionId: 'a', votes: 3 }, { optionId: 'b', votes: 1 }] });
    expect(t.all('total-row').map((r) => text(r))).toEqual(['Answer a 3 votes', 'Answer b 1 votes']);
    expect(text(t.one('total-all'))).toBe('4 votes in all');
    expect(t.one('totals')!.getAttribute('aria-label')).toBe('Totals (organisers only)');
    expect(t.repo.results).toHaveBeenCalledWith('p1');
  });

  it('names what each move does to attendees, and moves a poll to any other state', async () => {
    const t = await setup(PollEditPage, published());
    expect(t.all('state-move')).toHaveLength(3);
    expect(t.all('effect').map((e) => text(e))).toEqual(['Attendees will no longer see this poll.', 'Attendees can see this poll but not vote.', 'Attendees will no longer see this poll. You still see it here.']);
    await t.click(t.one('set-ended'));
    expect(t.repo.setStatus).toHaveBeenCalledWith('p1', 'ended');
    await t.click(t.one('set-archived'));
    expect(t.repo.setStatus).toHaveBeenLastCalledWith('p1', 'archived');
  });

  it('says when the poll opens: now when it has no start time', async () => {
    const t = await setup(PollEditPage, draft());
    expect(text(t.one('opens-line'))).toBe('Opens as soon as it is published.');
  });

  it('warns that votes are kept when a poll with votes is moved to draft or archived', async () => {
    const t = await setup(PollEditPage, { ...published(), totals: [{ optionId: 'a', votes: 5 }] });
    t.repo.setStatus.mockImplementationOnce(async () => { t.state.polls = t.state.polls.map((p) => ({ ...p, status: 'archived' as const })); return { ok: true as const, value: t.state.polls[0] }; });
    await t.click(t.one('set-archived'));
    expect(text(t.one('votes-kept'))).toBe('The 5 votes are kept and come back if the poll is published again.');
    expect(t.repo.setStatus).toHaveBeenCalledWith('p1', 'archived');
  });

  it('reopens an ended poll straight away when its end time is not in the past', async () => {
    const t = await setup(PollEditPage, published({ status: 'ended' }));
    await t.click(t.one('set-published'));
    expect(t.one('reopen-prompt')).toBeNull();
    expect(t.repo.update).not.toHaveBeenCalled();
    expect(t.repo.setStatus).toHaveBeenCalledWith('p1', 'published');
  });

  it('asks for a new end time when the old one has passed, and saves it together with the reopening', async () => {
    const t = await setup(PollEditPage, published({ status: 'ended', endAt: iso(NOW - 60_000) }));
    await t.click(t.one('set-published'));
    expect(t.one('reopen-prompt')).not.toBeNull();
    expect(t.repo.setStatus).not.toHaveBeenCalled();
    await t.type(t.one('reopen-end'), '2027-06-01T15:00'); // BST: 14:00Z
    await t.click(t.one('reopen-confirm'));
    expect(t.repo.update).toHaveBeenCalledWith('p1', expect.objectContaining({ endAt: '2027-06-01T14:00:00.000Z' }));
    expect(t.repo.setStatus).toHaveBeenCalledWith('p1', 'published');
    expect(t.one('reopen-prompt')).toBeNull();
  });

  it('lets the new end time be cleared', async () => {
    const t = await setup(PollEditPage, published({ status: 'ended', endAt: iso(NOW - 60_000) }));
    await t.click(t.one('set-published'));
    await t.click(t.one('reopen-confirm'));
    expect(t.repo.update).toHaveBeenCalledWith('p1', expect.objectContaining({ endAt: null }));
    expect(t.repo.setStatus).toHaveBeenCalledWith('p1', 'published');
  });

  it('does not publish when the new end time is refused', async () => {
    const t = await setup(PollEditPage, published({ status: 'ended', endAt: iso(NOW - 60_000) }));
    t.repo.update.mockResolvedValueOnce({ ok: false, labelKey: 'polls.manage.error.end_before_start' } as never);
    await t.click(t.one('set-published'));
    await t.click(t.one('reopen-confirm'));
    expect(t.repo.setStatus).not.toHaveBeenCalled();
    expect(text(t.one('editor-error'))).toBe('The closing time must be after the opening time.');
  });

  it('shows the reason when a state change is refused', async () => {
    const t = await setup(PollEditPage, draft());
    t.repo.setStatus.mockResolvedValueOnce({ ok: false, labelKey: 'polls.manage.error.options_min' } as never);
    await t.click(t.one('set-published'));
    expect(text(t.one('editor-error'))).toBe('A poll needs at least two answers.');
  });

  it('deletes only after a confirmation that says the votes go too', async () => {
    const t = await setup(PollEditPage, { ...published(), totals: [{ optionId: 'a', votes: 4 }] });
    await t.click(t.one('delete'));
    expect(text(t.one('confirm'))).toContain('Delete this poll and its 4 votes? This cannot be undone.');
    expect(t.repo.remove).not.toHaveBeenCalled();
    await t.click(t.one('confirm-no'));
    expect(t.one('confirm')).toBeNull();
    await t.click(t.one('delete'));
    await t.click(t.one('confirm-yes'));
    expect(t.repo.remove).toHaveBeenCalledWith('p1');
    expect(t.navigate).toHaveBeenCalled();
  });

  it('shows markup in a question and in answers as text', async () => {
    const t = await setup(PollEditPage, { polls: [poll('p1', { question: HOSTILE })], options: [option('p1', 'a', 0, HOSTILE), option('p1', 'b', 1)], params: { id: 'p1' } });
    expect((t.one('field-question') as HTMLInputElement).value).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('says a poll is not found for an unknown id, with no editing form', async () => {
    const t = await setup(PollEditPage, { params: { id: 'nope' } });
    expect(text(t.one('not-found'))).toBe('This poll is not available.');
    expect(t.one('poll-form')).toBeNull();
  });
});
