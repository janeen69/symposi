import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventContent } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { ActiveEventStore } from './active-event';
import { EMPTY_CONTENT } from './cached-reads';
import { ContentEditorStore } from './content-editor';
import { EditingStore } from './editing';
import { NETWORK } from './network';
import { SessionStore } from './session-store';
import { CONTENT_REPOSITORY } from './symposi';

const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, isPublished: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const event = (id: string) => ({ id, organisationId: 'o', slug: id, name: id, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 });
const open = (store: ActiveEventStore, id: string) => store.resolution.set({ kind: 'found', event: event(id), labels: createEventLabelResolver(id, []) });
const flush = async () => { for (let i = 0; i < 5; i++) { TestBed.tick(); await Promise.resolve(); } };

function setup(options: { online?: boolean } = {}) {
  const content: EventContent = { ...EMPTY_CONTENT, infoPages: [{ ...base, id: 'p2', slug: 'b', title: 'B', bodyMd: 'x', sortOrder: 2 }, { ...base, id: 'p1', slug: 'a', title: 'A', bodyMd: 'x', sortOrder: 1 }] };
  const state = { content, online: options.online ?? true };
  const repo = {
    listContent: vi.fn(async () => ({ ok: true as const, value: state.content })),
    createInfoPage: vi.fn(async () => ({ ok: true as const, value: {} })),
    updateInfoPage: vi.fn(async () => ({ ok: true as const, value: {} })),
    createFaqGroup: vi.fn(async () => ({ ok: true as const, value: {} })),
    deleteVenue: vi.fn(async () => ({ ok: true as const, value: { removed: true } })),
    setPublished: vi.fn(async () => ({ ok: true as const, value: { id: 'p1', isPublished: true } })),
    reorder: vi.fn(async () => ({ ok: true as const, value: { updated: 2 } })),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: CONTENT_REPOSITORY, useValue: repo },
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: () => () => undefined } },
    ],
  });
  const active = TestBed.inject(ActiveEventStore);
  open(active, 'a');
  const store = TestBed.inject(ContentEditorStore);
  return { repo, state, active, store };
}

describe('ContentEditorStore', () => {
  it('loads every row of the open event, in reading order, published or not', async () => {
    const { store, repo } = setup();
    await flush();
    expect(repo.listContent).toHaveBeenCalledWith('a');
    expect(store.state()).toBe('ready');
    expect(store.pages().map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('a successful write reads the rows again, so the list shows what the database holds', async () => {
    const { store, repo, state } = setup();
    await flush();
    state.content = { ...EMPTY_CONTENT, infoPages: [{ ...base, id: 'p3', slug: 'c', title: 'C', bodyMd: 'x' }] };
    const res = await store.createPage({ slug: 'c', title: 'C', bodyMd: 'x' });
    expect(res.ok).toBe(true);
    expect(repo.createInfoPage).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { slug: 'c', title: 'C', bodyMd: 'x' });
    expect(repo.listContent).toHaveBeenCalledTimes(2);
    expect(store.pages().map((p) => p.id)).toEqual(['p3']);
    expect(store.error()).toBeNull();
  });

  it('a refused write reports its label key, changes nothing, and does not read again', async () => {
    const { store, repo } = setup();
    await flush();
    repo.updateInfoPage.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.not_allowed' } as never);
    const res = await store.updatePage('p1', { title: 'New' });
    expect(res).toEqual({ ok: false, labelKey: 'content.error.not_allowed' });
    expect(store.error()).toBe('content.error.not_allowed');
    expect(repo.listContent).toHaveBeenCalledTimes(1);
    expect(store.pages().map((p) => p.title)).toEqual(['A', 'B']);
    expect(store.busy()).toBe(false);
  });

  it('a duplicate shows its own label key, and the next write clears it', async () => {
    const { store, repo } = setup();
    await flush();
    repo.createFaqGroup.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.duplicate' } as never);
    await store.createGroup({ title: 'In-Person' });
    expect(store.error()).toBe('content.error.duplicate');
    await store.createGroup({ title: 'Other' });
    expect(store.error()).toBeNull();
  });

  it('a double press sends one request and both callers get its result', async () => {
    const { store, repo } = setup();
    await flush();
    let release!: () => void;
    repo.createInfoPage.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve({ ok: true as const, value: {} }); }));
    const first = store.createPage({ slug: 'c', title: 'C', bodyMd: 'x' });
    expect(store.busy()).toBe(true);
    const second = store.createPage({ slug: 'c', title: 'C', bodyMd: 'x' });
    release();
    expect(await first).toBe(await second);
    expect(repo.createInfoPage).toHaveBeenCalledTimes(1);
    expect(store.busy()).toBe(false);
  });

  it('makes no request while offline, and says so', async () => {
    const { store, repo, state } = setup();
    await flush();
    state.online = false;
    const res = await store.setPublished('info_page', 'p1', true);
    expect(res).toEqual({ ok: false, labelKey: 'shell.offline.title' });
    expect(store.error()).toBe('shell.offline.title');
    expect(repo.setPublished).not.toHaveBeenCalled();
  });

  it('is offline, without a request, when the first read cannot run', async () => {
    const { store, repo } = setup({ online: false });
    await flush();
    expect(store.state()).toBe('offline');
    expect(repo.listContent).not.toHaveBeenCalled();
  });

  it('keeps showing what it has when a later read fails, and reports it', async () => {
    const { store, repo } = setup();
    await flush();
    repo.listContent.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.generic' } as never);
    await store.reload();
    expect(store.state()).toBe('ready');
    expect(store.error()).toBe('content.error.generic');
    expect(store.pages()).toHaveLength(2);
  });

  it('reports an error when the very first read fails', async () => {
    const { store, repo } = setup();
    repo.listContent.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.not_allowed' } as never);
    await flush();
    expect(store.state()).toBe('error');
    expect(store.error()).toBe('content.error.not_allowed');
  });

  it('empties at once when another event opens, and the new event is read', async () => {
    const { store, repo, active, state } = setup();
    await flush();
    expect(store.pages()).toHaveLength(2);
    state.content = EMPTY_CONTENT;
    active.clear();
    await flush();
    expect(store.pages()).toEqual([]);
    open(active, 'b');
    await flush();
    expect(repo.listContent).toHaveBeenLastCalledWith('b');
  });

  it('ignores an answer for an event that is no longer open', async () => {
    const { store, repo, active } = setup();
    await flush();
    let late!: (v: { ok: true; value: EventContent }) => void;
    repo.listContent.mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }));
    open(active, 'b');
    await flush();
    active.clear(); // b closes before its rows arrive
    await flush();
    late({ ok: true, value: { ...EMPTY_CONTENT, infoPages: [{ ...base, id: 'late', slug: 'l', title: 'Late', bodyMd: 'x' }] } });
    await flush();
    expect(store.pages()).toEqual([]);
  });

  it('removes by kind and reorders with the full list of ids', async () => {
    const { store, repo } = setup();
    await flush();
    await store.remove('venue', 'v1');
    expect(repo.deleteVenue).toHaveBeenCalledWith('v1');
    await store.reorder('info_page', ['p2', 'p1']);
    expect(repo.reorder).toHaveBeenCalledWith('info_page', 'a', ['p2', 'p1']);
  });
});

describe('EditingStore', () => {
  function editing(roles: string[] | null) {
    const memberships = signal(roles === null ? [] : [{ eventId: 'a', roles }]);
    TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: { memberships } }] });
    open(TestBed.inject(ActiveEventStore), 'a');
    return { canEdit: TestBed.inject(EditingStore).canEdit, memberships };
  }

  it.each([[['organiser_editor'], true], [['organiser_owner'], true], [['organiser_viewer'], false], [['attendee', 'speaker'], false], [null, false]])('%j may edit: %s', (roles, expected) => {
    expect(editing(roles as string[] | null).canEdit()).toBe(expected);
  });

  it('looks at the open event’s roles only, not another event’s', () => {
    const memberships = signal([{ eventId: 'other', roles: ['organiser_owner'] }, { eventId: 'a', roles: ['organiser_viewer'] }]);
    TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: { memberships } }] });
    open(TestBed.inject(ActiveEventStore), 'a');
    expect(TestBed.inject(EditingStore).canEdit()).toBe(false);
  });

  it('follows a change of role', () => {
    const { canEdit, memberships } = editing(['organiser_viewer']);
    expect(canEdit()).toBe(false);
    memberships.set([{ eventId: 'a', roles: ['organiser_viewer', 'organiser_editor'] }]);
    expect(canEdit()).toBe(true);
  });
});
