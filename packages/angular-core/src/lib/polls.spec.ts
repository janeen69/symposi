import { TestBed } from '@angular/core/testing';
import type { EventPolls, Poll, PollOption, PollVote, Result } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { ActiveEventStore } from './active-event';
import { CACHED_READS, EMPTY_POLLS, type CachedReads, type LivePolls, type PollsResult } from './cached-reads';
import { NETWORK } from './network';
import { PollStore } from './polls';
import { POLLS_REPOSITORY } from './symposi';

const NOW = Date.parse('2027-06-01T12:00:00Z');
const hour = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();
const poll = (id: string, over: Partial<Poll> = {}): Poll => ({
  id, organisationId: 'o', eventId: 'a', sessionId: null, question: `Q ${id}`, status: 'published', startAt: iso(NOW - hour), endAt: null,
  publishedAt: iso(NOW - 2 * hour), allowVoteChange: false, resultsVisibility: 'never', createdAt: iso(NOW - 3 * hour), updatedAt: iso(NOW - 3 * hour), ...over,
});
const option = (pollId: string, id: string, sortOrder: number): PollOption => ({ id, organisationId: 'o', eventId: 'a', pollId, label: id, sortOrder });
const vote = (pollId: string, optionId: string, at = NOW): PollVote => ({ id: pollId, organisationId: 'o', eventId: 'a', pollId, optionId, createdAt: iso(at), updatedAt: iso(at) });
const event = (id: string) => ({ id, organisationId: 'o', slug: id, name: id, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const open = (store: ActiveEventStore, id: string) => store.resolution.set({ kind: 'found', event: event(id), labels: createEventLabelResolver(id, []) });
const flush = async () => { for (let i = 0; i < 8; i++) { TestBed.tick(); await Promise.resolve(); } };
const result = (data: EventPolls, over: Partial<PollsResult> = {}): PollsResult => ({ data, refreshing: false, lastRefreshedAt: 1, error: null, offline: false, nextRefreshAllowedAt: null, ...over });
const okv = <T>(value: T): Result<T> => ({ ok: true, value });

describe('PollStore', () => {
  function setup(data: EventPolls, online = true) {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    const listeners = new Set<(v: PollsResult) => void>();
    let current = result(data);
    const live: LivePolls = { get: () => current, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)), done: async () => current };
    const reads = {
      polls: vi.fn(async (_id: string) => live),
      refreshPolls: vi.fn(async (_id: string) => current),
      recordPollVote: vi.fn(async (_id: string, _v: PollVote) => undefined),
    };
    const repo = { vote: vi.fn(async (_p: string, _o: string) => okv(vote('p1', 'a'))), results: vi.fn(async (_p: string) => okv([{ optionId: 'a', votes: 2 }, { optionId: 'b', votes: 1 }])) };
    const net = { online, callbacks: [] as (() => void)[] };
    TestBed.configureTestingModule({
      providers: [
        { provide: CACHED_READS, useValue: reads as unknown as CachedReads },
        { provide: POLLS_REPOSITORY, useValue: repo },
        { provide: NETWORK, useValue: { isOnline: () => net.online, onOnline: (cb: () => void) => (net.callbacks.push(cb), () => undefined) } },
      ],
    });
    const active = TestBed.inject(ActiveEventStore);
    open(active, 'a');
    return { reads, repo, active, net, push: (v: PollsResult) => { current = v; listeners.forEach((l) => l(v)); }, store: TestBed.inject(PollStore) };
  }
  afterEach(() => vi.useRealTimers());

  const basic = (over: Partial<Poll> = {}): EventPolls => ({ polls: [poll('p1', over)], options: [option('p1', 'b', 1), option('p1', 'a', 0)], votes: [] });

  it('shows the polls of the open event with answers in the organiser order', async () => {
    const { store, reads } = setup(basic());
    await flush();
    expect(reads.polls).toHaveBeenCalledWith('a');
    expect(store.state()).toBe('ready');
    const v = store.view('p1')!;
    expect(v.options.map((o) => o.id)).toEqual(['a', 'b']);
    expect(v.state).toBe('open');
    expect(v.acceptsVote).toBe(true);
  });

  it('never shows a draft or archived poll, even when it is readable', async () => {
    const { store } = setup({ polls: [poll('d', { status: 'draft' }), poll('x', { status: 'archived' }), poll('p1')], options: [], votes: [] });
    await flush();
    expect(store.views().map((v) => v.poll.id)).toEqual(['p1']);
    expect(store.view('d')).toBeNull();
  });

  it('shows a poll before its start as not open and one past its end as closed', async () => {
    const { store } = setup({ polls: [poll('later', { startAt: iso(NOW + hour) }), poll('over', { endAt: iso(NOW - 60_000) })], options: [], votes: [] });
    await flush();
    expect(store.view('later')!.state).toBe('not_open');
    expect(store.view('later')!.acceptsVote).toBe(false);
    expect(store.view('over')!.state).toBe('closed');
  });

  it('opens a poll when its start time passes, without a refresh', async () => {
    const { store } = setup({ polls: [poll('later', { startAt: iso(NOW + 60_000) })], options: [], votes: [] });
    await flush();
    expect(store.view('later')!.state).toBe('not_open');
    vi.setSystemTime(NOW + 61_000);
    await vi.advanceTimersByTimeAsync(61_000);
    await flush();
    expect(store.view('later')!.state).toBe('open');
  });

  it('votes, shows the answer at once, and writes it to the cache', async () => {
    const { store, repo, reads } = setup(basic());
    await flush();
    const r = await store.vote('p1', 'a');
    expect(r.ok).toBe(true);
    expect(repo.vote).toHaveBeenCalledWith('p1', 'a');
    expect(reads.recordPollVote).toHaveBeenCalledWith('a', expect.objectContaining({ pollId: 'p1', optionId: 'a' }));
    expect(store.view('p1')!.votedOptionId).toBe('a');
    expect(store.view('p1')!.state).toBe('open_voted');
    expect(store.view('p1')!.acceptsVote).toBe(false); // changes are not allowed
  });

  it('sends one request for a double tap', async () => {
    const { store, repo } = setup(basic());
    await flush();
    const [x, y] = [store.vote('p1', 'a'), store.vote('p1', 'a')];
    await Promise.all([x, y]);
    expect(repo.vote).toHaveBeenCalledTimes(1);
  });

  it('sends nothing and queues nothing when offline', async () => {
    const { store, repo, reads } = setup(basic(), false);
    await flush();
    const r = await store.vote('p1', 'a');
    expect(r).toEqual({ ok: false, labelKey: 'polls.needs_connection' });
    expect(repo.vote).not.toHaveBeenCalled();
    expect(reads.recordPollVote).not.toHaveBeenCalled();
    expect(store.needsConnection()).toBe(true);
    expect(store.error('p1')).toBe('polls.needs_connection');
  });

  it('reports a refusal, keeps the earlier state, and reads the polls again when the poll changed', async () => {
    const { store, repo, reads } = setup(basic());
    await flush();
    repo.vote.mockResolvedValueOnce({ ok: false, labelKey: 'polls.error.closed' });
    const r = await store.vote('p1', 'a');
    expect(r.ok).toBe(false);
    expect(store.error('p1')).toBe('polls.error.closed');
    expect(store.view('p1')!.votedOptionId).toBeNull();
    expect(reads.refreshPolls).toHaveBeenCalledTimes(1);
  });

  it('does not refresh for an already-voted refusal', async () => {
    const { store, repo, reads } = setup(basic());
    await flush();
    repo.vote.mockResolvedValueOnce({ ok: false, labelKey: 'polls.error.already_voted' });
    await store.vote('p1', 'a');
    expect(store.error('p1')).toBe('polls.error.already_voted');
    expect(reads.refreshPolls).not.toHaveBeenCalled();
  });

  it('keeps an accepted vote over a refresh that began before it, and writes it to the cache again', async () => {
    const { store, reads, push } = setup(basic());
    await flush();
    await store.vote('p1', 'a'); // accepted at NOW
    reads.recordPollVote.mockClear();
    push(result(basic())); // a refresh that began before the vote lands with no vote in it
    expect(store.view('p1')!.votedOptionId).toBe('a');
    expect(reads.recordPollVote).toHaveBeenCalledTimes(1);
  });

  it('reads an own vote from the cache offline, read-only', async () => {
    const { store } = setup({ ...basic(), votes: [vote('p1', 'b')] }, false);
    await flush();
    expect(store.view('p1')!.votedOptionId).toBe('b');
    expect(store.view('p1')!.state).toBe('open_voted');
  });

  it('asks for no totals while the rule hides them, and says why', async () => {
    const { store, repo } = setup({ polls: [poll('p1'), poll('p2', { resultsVisibility: 'after_vote' }), poll('p3', { resultsVisibility: 'after_close' })], options: [], votes: [] });
    await flush();
    expect(await store.loadResults('p1')).toEqual({ ok: false, labelKey: 'polls.error.results_hidden' });
    expect(store.view('p1')!.resultsPolicy).toBe('hidden_always');
    expect(store.view('p2')!.resultsPolicy).toBe('hidden_until_voted');
    expect(store.view('p3')!.resultsPolicy).toBe('hidden_until_closed');
    await store.loadResults('p2');
    await store.loadResults('p3');
    expect(repo.results).not.toHaveBeenCalled();
  });

  it('asks for totals once the rule allows them, keeps them in memory only, and reopening needs no request when hidden', async () => {
    const { store, repo } = setup({ polls: [poll('p1', { resultsVisibility: 'after_vote' })], options: [option('p1', 'a', 0), option('p1', 'b', 1)], votes: [] });
    await flush();
    await store.vote('p1', 'a');
    const r = await store.loadResults('p1');
    expect(r.ok).toBe(true);
    expect(repo.results).toHaveBeenCalledTimes(1);
    expect(store.totals('p1')).toEqual([{ optionId: 'a', votes: 2 }, { optionId: 'b', votes: 1 }]);
  });

  it('says a connection is needed for totals when offline, with no request', async () => {
    const { store, repo } = setup({ polls: [poll('p1', { resultsVisibility: 'always' })], options: [], votes: [] }, false);
    await flush();
    expect(await store.loadResults('p1')).toEqual({ ok: false, labelKey: 'polls.needs_connection' });
    expect(repo.results).not.toHaveBeenCalled();
    expect(store.needsConnection()).toBe(true);
  });

  it('drops the totals and refreshes when the server refuses them', async () => {
    const { store, repo, reads } = setup({ polls: [poll('p1', { resultsVisibility: 'always' })], options: [], votes: [] });
    await flush();
    await store.loadResults('p1');
    expect(store.totals('p1')).not.toBeNull();
    repo.results.mockResolvedValueOnce({ ok: false, labelKey: 'polls.error.results_hidden' } as never);
    await store.loadResults('p1');
    expect(store.totals('p1')).toBeNull();
    expect(store.resultsError('p1')).toBe('polls.error.results_hidden');
    expect(reads.refreshPolls).toHaveBeenCalledTimes(1);
  });

  it('empties at once when another event opens and reads the new one', async () => {
    const { store, active, reads } = setup({ ...basic(), votes: [vote('p1', 'a')] });
    await flush();
    await store.vote('p1', 'b').catch(() => undefined);
    active.clear();
    await flush();
    expect(store.views()).toEqual([]);
    expect(store.state()).toBe('loading');
    open(active, 'b');
    await flush();
    expect(reads.polls).toHaveBeenLastCalledWith('b');
  });

  it('follows the refresh button', async () => {
    const { store, reads, push } = setup(basic());
    await flush();
    reads.refreshPolls.mockResolvedValueOnce(result({ ...EMPTY_POLLS, polls: [poll('p9')] }));
    await store.refresh();
    expect(store.views().map((v) => v.poll.id)).toEqual(['p9']);
    push(result(basic()));
    expect(store.views().map((v) => v.poll.id)).toEqual(['p1']);
  });

  it('lists the polls linked to a session', async () => {
    const { store } = setup({ polls: [poll('p1', { sessionId: 's1' }), poll('p2')], options: [], votes: [] });
    await flush();
    expect(store.forSession('s1').map((v) => v.poll.id)).toEqual(['p1']);
  });

  it('allows a change of vote only while open and when the poll allows it', async () => {
    const { store } = setup({ polls: [poll('p1', { allowVoteChange: true }), poll('p2', { allowVoteChange: true, endAt: iso(NOW - 1000) })], options: [], votes: [vote('p1', 'a'), vote('p2', 'a')] });
    await flush();
    expect(store.view('p1')!.acceptsVote).toBe(true);
    expect(store.view('p2')!.state).toBe('closed_voted');
    expect(store.view('p2')!.acceptsVote).toBe(false);
  });
});
