import { TestBed } from '@angular/core/testing';
import type { Poll, PollOption } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { ActiveEventStore } from './active-event';
import { NETWORK } from './network';
import { PollEditorStore } from './poll-editor';
import { POLLS_REPOSITORY } from './symposi';

const poll = (id: string, over: Partial<Poll> = {}): Poll => ({
  id, organisationId: 'o', eventId: 'a', sessionId: null, question: `Q ${id}`, status: 'draft', startAt: null, endAt: null, publishedAt: null,
  allowVoteChange: false, resultsVisibility: 'never', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', ...over,
});
const option = (pollId: string, id: string, sortOrder: number): PollOption => ({ id, organisationId: 'o', eventId: 'a', pollId, label: id, sortOrder });
const event = (id: string) => ({ id, organisationId: 'o', slug: id, name: id, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const open = (store: ActiveEventStore, id: string) => store.resolution.set({ kind: 'found', event: event(id), labels: createEventLabelResolver(id, []) });
const flush = async () => { for (let i = 0; i < 8; i++) { TestBed.tick(); await Promise.resolve(); } };

describe('PollEditorStore', () => {
  function setup(online = true) {
    const state = { online, polls: [poll('p2', { status: 'published', startAt: '2027-06-02T00:00:00Z' }), poll('p1', { status: 'archived', startAt: '2027-06-01T00:00:00Z' })], options: [option('p1', 'b', 1), option('p1', 'a', 0)] };
    const ok = <T>(value: T) => vi.fn(async (..._a: unknown[]) => ({ ok: true as const, value }));
    const repo = {
      list: vi.fn(async () => ({ ok: true as const, value: state.polls })),
      listOptions: vi.fn(async () => ({ ok: true as const, value: state.options })),
      results: vi.fn(async () => ({ ok: true as const, value: [{ optionId: 'a', votes: 3 }] })),
      create: ok(poll('n')), update: ok(poll('p1')), setStatus: ok(poll('p1')), setOptions: ok([]), renameOption: ok({}), remove: ok({ removed: true }),
    };
    TestBed.configureTestingModule({ providers: [
      { provide: POLLS_REPOSITORY, useValue: repo },
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: () => () => undefined } },
    ] });
    const active = TestBed.inject(ActiveEventStore);
    open(active, 'a');
    return { repo, state, active, store: TestBed.inject(PollEditorStore) };
  }
  const input = { question: 'Q', sessionId: null, startAt: null, endAt: null, allowVoteChange: false, resultsVisibility: 'never' as const };

  it('lists every poll in every state, by opening time, filterable by state', async () => {
    const { store } = setup();
    await flush();
    expect(store.state()).toBe('ready');
    expect(store.polls().map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(store.inState('archived').map((p) => p.id)).toEqual(['p1']);
    expect(store.inState('all')).toHaveLength(2);
    expect(store.optionsOf('p1').map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('a successful write reads again; a refusal reports its label key', async () => {
    const { store, repo } = setup();
    await flush();
    expect((await store.create(input, ['x', 'y'])).ok).toBe(true);
    expect(repo.create).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, input, ['x', 'y']);
    expect(repo.list).toHaveBeenCalledTimes(2);
    repo.setStatus.mockResolvedValueOnce({ ok: false, labelKey: 'polls.manage.error.options_min' } as never);
    expect((await store.setStatus('p1', 'published')).ok).toBe(false);
    expect(store.error()).toBe('polls.manage.error.options_min');
    expect(repo.list).toHaveBeenCalledTimes(2);
  });

  it('sends nothing offline', async () => {
    const { store, repo } = setup(false);
    await flush();
    expect(store.state()).toBe('offline');
    expect(await store.remove('p1')).toEqual({ ok: false, labelKey: 'polls.needs_connection' });
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('reads one poll’s totals', async () => {
    const { store } = setup();
    await flush();
    expect(store.totalsOf('p1')).toBeNull();
    await store.loadTotals('p1');
    expect(store.totalsOf('p1')).toEqual([{ optionId: 'a', votes: 3 }]);
  });

  it('reopening saves a new end time first, then publishes; without one it only publishes', async () => {
    const { store, repo } = setup();
    await flush();
    const order: string[] = [];
    repo.update.mockImplementationOnce(async () => (order.push('update'), { ok: true as const, value: poll('p1') }));
    repo.setStatus.mockImplementationOnce(async () => (order.push('status'), { ok: true as const, value: poll('p1') }));
    await store.reopen(poll('p1', { status: 'ended', endAt: '2027-06-01T10:00:00Z' }), null);
    expect(order).toEqual(['update', 'status']);
    expect(repo.update).toHaveBeenCalledWith('p1', expect.objectContaining({ endAt: null }));
    repo.update.mockClear();
    await store.reopen(poll('p1', { status: 'ended' }), undefined);
    expect(repo.update).not.toHaveBeenCalled();
    expect(repo.setStatus).toHaveBeenLastCalledWith('p1', 'published');
  });

  it('does not publish when saving the new end time is refused', async () => {
    const { store, repo } = setup();
    await flush();
    repo.update.mockResolvedValueOnce({ ok: false, labelKey: 'polls.manage.error.end_before_start' } as never);
    const r = await store.reopen(poll('p1', { status: 'ended' }), '2027-01-01T00:00:00Z');
    expect(r.ok).toBe(false);
    expect(repo.setStatus).not.toHaveBeenCalled();
  });

  it('empties when another event opens', async () => {
    const { store, active, repo } = setup();
    await flush();
    active.clear();
    await flush();
    expect(store.polls()).toEqual([]);
    open(active, 'b');
    await flush();
    expect(repo.list).toHaveBeenLastCalledWith('b');
  });
});
