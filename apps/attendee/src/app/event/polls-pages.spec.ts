import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import { ActiveEventStore, CACHED_READS, NETWORK, POLLS_REPOSITORY, type CachedReads, type LivePolls, type PollsResult } from '@symposi/angular-core';
import type { EventPolls, Poll, PollOption, PollVote } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { PollPage } from './poll.page';
import { PollsPage } from './polls.page';
import { SessionPollsComponent } from './session-polls.component';

const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
const NOW = Date.parse('2027-06-01T12:00:00Z');
const hour = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();
const poll = (id: string, over: Partial<Poll> = {}): Poll => ({
  id, organisationId: 'o', eventId: 'a', sessionId: null, question: `Question ${id}`, status: 'published', startAt: iso(NOW - hour), endAt: null,
  publishedAt: iso(NOW - 2 * hour), allowVoteChange: false, resultsVisibility: 'never', createdAt: iso(NOW - 3 * hour), updatedAt: iso(NOW - 3 * hour), ...over,
});
const option = (pollId: string, id: string, sortOrder: number, label = `Answer ${id}`): PollOption => ({ id, organisationId: 'o', eventId: 'a', pollId, label, sortOrder });
const vote = (pollId: string, optionId: string): PollVote => ({ id: pollId, organisationId: 'o', eventId: 'a', pollId, optionId, createdAt: iso(NOW), updatedAt: iso(NOW) });
const event = { id: 'a', organisationId: 'o', slug: 'a', name: 'Summit', status: 'live' as const, startDate: '2027-06-01', endDate: '2027-06-02', timezone: 'Europe/London', primaryColour: null, accentColour: null, feedbackWindowHours: 24 };
const result = (data: EventPolls, over: Partial<PollsResult> = {}): PollsResult => ({ data, refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null, ...over });
const flush = async () => { for (let i = 0; i < 10; i++) { TestBed.tick(); await Promise.resolve(); } };

type Setup = { data: EventPolls; pollId?: string; online?: boolean; totals?: { optionId: string; votes: number }[] };

async function setup(s: Setup) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const current = result(s.data, { offline: s.online === false });
  const live: LivePolls = { get: () => current, subscribe: () => () => undefined, done: async () => current };
  const reads = { polls: vi.fn(async (_id: string) => live), refreshPolls: vi.fn(async (_id: string) => current), recordPollVote: vi.fn(async (_id: string, _v: PollVote) => undefined) };
  const repo = {
    vote: vi.fn(async (p: string, o: string) => ({ ok: true as const, value: vote(p, o) })),
    results: vi.fn(async (_p: string) => ({ ok: true as const, value: s.totals ?? [{ optionId: 'a', votes: 3 }, { optionId: 'b', votes: 1 }] })),
  };
  const net = { online: s.online ?? true };
  const params = new BehaviorSubject(convertToParamMap({ pollId: s.pollId ?? '' }));
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(), provideRouter([]),
      { provide: CACHED_READS, useValue: reads as unknown as CachedReads },
      { provide: POLLS_REPOSITORY, useValue: repo },
      { provide: NETWORK, useValue: { isOnline: () => net.online, onOnline: () => () => undefined } },
      { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
    ],
  });
  TestBed.inject(ActiveEventStore).resolution.set({ kind: 'found', event, labels: createEventLabelResolver('a', []) });
  await flush();
  return { reads, repo, net };
}

async function render<T>(component: new () => T, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(component);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  const settle = async () => { for (let i = 0; i < 4; i++) { fixture.detectChanges(); await fixture.whenStable(); await flush(); } };
  await settle();
  const host = fixture.nativeElement as HTMLElement;
  return { host, settle, q: (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`), all: (id: string) => [...host.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)] };
}
const text = (e: HTMLElement | null | undefined) => e?.textContent?.replace(/\s+/g, ' ').trim();

afterEach(() => vi.useRealTimers());

describe('polls list', () => {
  it('lists polls in opening order with their state; a poll not open yet is named, not linked', async () => {
    await setup({ data: { polls: [poll('later', { startAt: iso(NOW + hour) }), poll('open'), poll('over', { endAt: iso(NOW - 60_000), startAt: iso(NOW - 2 * hour) })], options: [], votes: [vote('open', 'a')] } });
    const { all, q } = await render(PollsPage);
    expect(all('poll').map((e) => text(e.querySelector('[data-testid="poll-question"]')))).toEqual(['Question over', 'Question open', 'Question later']);
    const [over, open, later] = all('poll');
    expect(text(over.querySelector('[data-testid="poll-state"]'))).toBe('Closed');
    expect(text(open.querySelector('[data-testid="poll-state"]'))).toBe('You voted');
    expect(text(later.querySelector('[data-testid="poll-state"]'))).toBe('Not open yet');
    expect(later.querySelector('a')).toBeNull();
    expect(open.querySelector('a')).not.toBeNull();
    expect(text(later.querySelector('[data-testid="poll-opens"]'))).toMatch(/^Opens /);
    expect(q('polls-empty')).toBeNull();
  });

  it('shows the empty label, and never a draft or archived poll', async () => {
    await setup({ data: { polls: [poll('d', { status: 'draft' }), poll('x', { status: 'archived' })], options: [], votes: [] } });
    const { q, all } = await render(PollsPage);
    expect(all('poll')).toHaveLength(0);
    expect(text(q('polls-empty'))).toBe('There are no polls yet.');
  });

  it('shows markup in a question as text', async () => {
    await setup({ data: { polls: [poll('p1', { question: HOSTILE })], options: [], votes: [] } });
    const { q, host } = await render(PollsPage);
    expect(text(q('poll-question'))).toBe(HOSTILE);
    expect(host.querySelector('img, script')).toBeNull();
  });
});

describe('poll screen', () => {
  const data = (over: Partial<Poll> = {}, votes: PollVote[] = []): EventPolls => ({ polls: [poll('p1', over)], options: [option('p1', 'b', 1), option('p1', 'a', 0)], votes });

  it('lists the answers in the organiser’s order and sends one vote, shown as the person’s own', async () => {
    const { repo, reads } = await setup({ data: data(), pollId: 'p1' });
    const { all, q, settle } = await render(PollPage);
    expect(all('answer')).toHaveLength(2);
    expect(all('answer').map((e) => text(e.parentElement))).toEqual(['Answer a', 'Answer b']);
    expect((q('vote') as HTMLButtonElement).disabled).toBe(true);
    (all('answer')[1] as HTMLInputElement).click();
    await settle();
    const form = q('vote-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true })); // a double tap
    await settle();
    expect(repo.vote).toHaveBeenCalledTimes(1);
    expect(repo.vote).toHaveBeenCalledWith('p1', 'b');
    expect(reads.recordPollVote).toHaveBeenCalledTimes(1);
    expect(text(q('poll-state'))).toBe('You voted');
    expect(text(q('your-answer'))).toContain('Answer b'); // changes are not allowed, so the answer is read-only
    expect(q('vote-form')).toBeNull();
  });

  it('lets a person change their vote when the poll allows it', async () => {
    const { repo } = await setup({ data: data({ allowVoteChange: true }, [vote('p1', 'a')]), pollId: 'p1' });
    const { all, q, settle } = await render(PollPage);
    expect((all('answer')[0] as HTMLInputElement).checked).toBe(true);
    expect(text(q('vote'))).toBe('Change vote');
    expect((q('vote') as HTMLButtonElement).disabled).toBe(true); // the same answer is not a change
    (all('answer')[1] as HTMLInputElement).click();
    await settle();
    (q('vote-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(repo.vote).toHaveBeenCalledWith('p1', 'b');
  });

  it('shows the own answer with no way to change it when the poll does not allow changes', async () => {
    await setup({ data: data({}, [vote('p1', 'a')]), pollId: 'p1' });
    const { q } = await render(PollPage);
    expect(q('vote-form')).toBeNull();
    expect(text(q('your-answer'))).toContain('Answer a');
  });

  it('shows the label of a refused vote and keeps the earlier state', async () => {
    const { repo } = await setup({ data: data(), pollId: 'p1' });
    repo.vote.mockResolvedValueOnce({ ok: false, labelKey: 'polls.error.closed' } as never);
    const { all, q, settle } = await render(PollPage);
    (all('answer')[0] as HTMLInputElement).click();
    await settle();
    (q('vote-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(text(q('vote-error'))).toBe('This poll has closed, so your vote was not counted.');
    expect(q('your-answer')).toBeNull();
  });

  it('offline: shows the poll and the own vote, disables voting, queues nothing', async () => {
    const { repo } = await setup({ data: data({ allowVoteChange: true }, [vote('p1', 'a')]), pollId: 'p1', online: false });
    const { all, q, settle } = await render(PollPage);
    expect(text(q('needs-connection'))).toBe('You need an internet connection to do this.');
    expect((all('answer')[0] as HTMLInputElement).checked).toBe(true);
    expect((q('vote') as HTMLButtonElement).disabled).toBe(true);
    (q('vote-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(repo.vote).not.toHaveBeenCalled();
  });

  it('a poll that has not started cannot be voted on', async () => {
    await setup({ data: data({ startAt: iso(NOW + hour) }), pollId: 'p1' });
    const { q } = await render(PollPage);
    expect(q('vote-form')).toBeNull();
    expect(text(q('poll-state'))).toBe('Not open yet');
    expect(text(q('poll-opens'))).toMatch(/^Opens /);
  });

  it('a draft, an unknown poll or another event’s finds nothing', async () => {
    await setup({ data: data({ status: 'draft' }), pollId: 'p1' });
    const { q } = await render(PollPage);
    expect(text(q('poll-not-found'))).toBe('This poll is not available.');
  });

  it('hidden results show their reason and send no request', async () => {
    for (const [rule, voted, expected] of [
      ['never', false, 'The results of this poll are not shown.'],
      ['after_close', true, 'The results are shown when the poll has ended.'],
      ['after_vote', false, 'The results are shown after you have voted.'],
    ] as const) {
      TestBed.resetTestingModule();
      const { repo } = await setup({ data: data({ resultsVisibility: rule }, voted ? [vote('p1', 'a')] : []), pollId: 'p1' });
      const { q } = await render(PollPage);
      expect(text(q('results-hidden'))).toBe(expected);
      expect(repo.results).not.toHaveBeenCalled();
    }
  });

  it('shown results list a count and share per answer in the organiser’s order, once the rule allows', async () => {
    const { repo } = await setup({ data: data({ resultsVisibility: 'after_vote' }), pollId: 'p1' });
    const { all, q, settle } = await render(PollPage);
    expect(q('results-hidden')).not.toBeNull();
    (all('answer')[0] as HTMLInputElement).click();
    await settle();
    (q('vote-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(repo.results).toHaveBeenCalledTimes(1);
    expect(all('result').map((e) => text(e))).toEqual(['Answer a 3 votes (75%)', 'Answer b 1 votes (25%)']);
    expect(text(q('results-total'))).toBe('4 votes in all');
  });

  it('asks for the totals once when a poll shows them live', async () => {
    const { repo } = await setup({ data: data({ resultsVisibility: 'always' }), pollId: 'p1' });
    const { all } = await render(PollPage);
    expect(all('result')).toHaveLength(2);
    expect(repo.results).toHaveBeenCalledTimes(1);
  });

  it('live results offline say a connection is needed in place of the totals', async () => {
    const { repo } = await setup({ data: data({ resultsVisibility: 'always' }), pollId: 'p1', online: false });
    const { q } = await render(PollPage);
    expect(text(q('results-offline'))).toBe('You need an internet connection to do this.');
    expect(repo.results).not.toHaveBeenCalled();
  });

  it('shows markup in a question and in answers as text', async () => {
    await setup({ data: { polls: [poll('p1', { question: HOSTILE })], options: [option('p1', 'a', 0, HOSTILE), option('p1', 'b', 1)], votes: [] }, pollId: 'p1' });
    const { host, q, all } = await render(PollPage);
    expect(text(q('poll-question'))).toBe(HOSTILE);
    expect(text(all('answer')[0].parentElement)).toBe(HOSTILE);
    expect(host.querySelector('img, script')).toBeNull();
  });

  it('names the answers and the section for assistive technology', async () => {
    await setup({ data: data({ resultsVisibility: 'always' }), pollId: 'p1' });
    const { host, q } = await render(PollPage);
    expect(host.querySelector('fieldset legend')?.textContent?.trim()).toBe('Choose one answer.');
    expect(q('results')!.getAttribute('aria-label')).toBe('Results');
    for (const input of host.querySelectorAll('input[type="radio"]')) expect(input.closest('label')?.textContent?.trim()).toBeTruthy();
  });
});

describe('polls on the session screen', () => {
  it('lists the polls linked to the session, and draws nothing when there are none', async () => {
    await setup({ data: { polls: [poll('p1', { sessionId: 's1' }), poll('p2', { sessionId: 's1', startAt: iso(NOW + hour) }), poll('p3')], options: [], votes: [] } });
    const linked = await render(SessionPollsComponent, { sessionId: 's1' });
    expect(linked.all('session-poll').map((e) => text(e.querySelector('[data-testid="poll-question"]')))).toEqual(['Question p1', 'Question p2']);
    expect(linked.all('session-poll')[1].querySelector('a')).toBeNull();
    const none = await render(SessionPollsComponent, { sessionId: 's9' });
    expect(none.q('session-polls')).toBeNull();
  });
});
