import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { ActiveEventStore, CONTENT_REPOSITORY, EMPTY_CONTENT, LABELS_REPOSITORY, NETWORK, SessionStore } from '@symposi/angular-core';
import type { EventContent } from '@symposi/data-access';
import { createEventLabelResolver } from '@symposi/labels';
import { FaqEditPage } from './faq.page';
import { OverviewPage } from './overview.page';
import { PageEditPage } from './page-edit.page';
import { PagesListPage } from './pages-list.page';
import { VenuesEditPage } from './venues.page';
import { WordingPage } from './wording.page';
import { activeAreaId } from './menu';

const base = { organisationId: 'o', eventId: 'a', sortOrder: 0, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
const page = (id: string, slug: string, title: string, o: { bodyMd?: string; isPublished?: boolean; sortOrder?: number } = {}) => ({ ...base, id, slug, title, bodyMd: o.bodyMd ?? 'Body', isPublished: o.isPublished ?? true, sortOrder: o.sortOrder ?? 0 });
const group = (id: string, title: string, o: { isPublished?: boolean; sortOrder?: number } = {}) => ({ ...base, id, title, isPublished: o.isPublished ?? true, sortOrder: o.sortOrder ?? 0 });
const entry = (id: string, groupId: string, question: string, o: { isPublished?: boolean; sortOrder?: number; answerMd?: string } = {}) => ({ ...base, id, groupId, question, answerMd: o.answerMd ?? 'Answer', isPublished: o.isPublished ?? true, sortOrder: o.sortOrder ?? 0 });
const venue = (id: string, name: string, o: { address?: string | null; notesMd?: string | null; isPublished?: boolean; sortOrder?: number } = {}) => ({ ...base, id, name, address: o.address ?? null, notesMd: o.notesMd ?? null, isPublished: o.isPublished ?? true, sortOrder: o.sortOrder ?? 0 });
const HOSTILE = '<img src=x onerror="alert(1)"><script>alert(2)</script>';

type Options = { content?: Partial<EventContent>; roles?: string[]; online?: boolean; overrides?: { eventId: string; key: string; value: string }[]; params?: Record<string, string> };

async function setup<T>(component: Type<T>, options: Options = {}) {
  const state = { content: { ...EMPTY_CONTENT, ...options.content } as EventContent, online: options.online ?? true, overrides: options.overrides ?? [] };
  const ok = <V>(value: V) => vi.fn(async () => ({ ok: true as const, value }));
  const repo = {
    listContent: vi.fn(async () => ({ ok: true as const, value: state.content })),
    createInfoPage: vi.fn(async () => ({ ok: true as const, value: { id: 'new' } })),
    updateInfoPage: ok({}), createFaqGroup: ok({}), updateFaqGroup: ok({}), createFaqEntry: ok({}), updateFaqEntry: ok({}),
    createVenue: ok({}), updateVenue: ok({}),
    deleteInfoPage: ok({ removed: true }), deleteFaqGroup: ok({ removed: true }), deleteFaqEntry: ok({ removed: true }), deleteVenue: ok({ removed: true }),
    setPublished: ok({}), reorder: ok({ updated: 2 }),
  };
  const labelsRepo = {
    listOverrides: vi.fn(async () => ({ ok: true as const, value: state.overrides })),
    saveOverride: vi.fn(async () => ({ ok: true as const, value: {} })),
    resetOverride: vi.fn(async () => ({ ok: true as const, value: { removed: true } })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: CONTENT_REPOSITORY, useValue: repo },
      { provide: LABELS_REPOSITORY, useValue: labelsRepo },
      { provide: NETWORK, useValue: { isOnline: () => state.online, onOnline: () => () => undefined } },
      { provide: SessionStore, useValue: { memberships: () => [{ eventId: 'a', roles: options.roles ?? ['organiser_editor'] }] } },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(options.params ?? {}) } } },
    ],
  });
  const active = TestBed.inject(ActiveEventStore);
  active.resolution.set({
    kind: 'found',
    labels: createEventLabelResolver('a', []),
    event: { id: 'a', organisationId: 'o', slug: 'a', name: 'A', status: 'live', startDate: '', endDate: '', timezone: 'UTC', primaryColour: null, accentColour: null, feedbackWindowHours: 24 },
  });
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
  const click = async (el: HTMLElement | null) => { el?.click(); await settle(); };
  const submit = async () => { const form = host.querySelector('form') as HTMLFormElement; form.dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  return { repo, labelsRepo, state, host, fixture, settle, all, one, type, click, submit };
}

const texts = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());

describe('menu', () => {
  it('maps an address to its area, and anything else to the overview', () => {
    expect(activeAreaId('/e/spring/pages/p1?org=x')).toBe('pages');
    expect(activeAreaId('/e/spring/wording')).toBe('wording');
    expect(activeAreaId('/e/spring')).toBe('overview');
  });
});

describe('overview', () => {
  it('shows how many of each area are published, with the wording link', async () => {
    const t = await setup(OverviewPage, { content: { infoPages: [page('p1', 'a', 'A'), page('p2', 'b', 'B', { isPublished: false })], venues: [venue('v1', 'V')] } });
    expect(t.one('overview-pages')?.textContent).toContain('1 of 2 published');
    expect(t.one('overview-venues')?.textContent).toContain('1 of 1 published');
    expect(t.one('overview-wording')).not.toBeNull();
  });
});

describe('pages list', () => {
  it('lists every page in order, published or not, with its state', async () => {
    const t = await setup(PagesListPage, { content: { infoPages: [page('p2', 'b', 'Second', { sortOrder: 2, isPublished: false }), page('p1', 'a', 'First', { sortOrder: 1 })] } });
    expect(texts(t.all('page-title'))).toEqual(['First', 'Second']);
    expect(texts(t.all('page-state'))).toEqual(['Published', 'Draft']);
  });

  it('empty: shows the empty state', async () => {
    const t = await setup(PagesListPage);
    expect(t.one('empty')?.textContent).toContain('There are no pages yet.');
  });

  it('publishes, and moves a page by sending the whole new order', async () => {
    const t = await setup(PagesListPage, { content: { infoPages: [page('p1', 'a', 'A', { sortOrder: 1 }), page('p2', 'b', 'B', { sortOrder: 2 })] } });
    await t.click(t.all('toggle-publish')[1]);
    expect(t.repo.setPublished).toHaveBeenCalledWith('info_page', 'p2', false);
    await t.click(t.all('move-down')[0]);
    expect(t.repo.reorder).toHaveBeenCalledWith('info_page', 'a', ['p2', 'p1']);
  });

  it('delete asks first, then deletes', async () => {
    const t = await setup(PagesListPage, { content: { infoPages: [page('p1', 'a', 'A')] } });
    await t.click(t.one('delete'));
    expect(t.repo.deleteInfoPage).not.toHaveBeenCalled();
    await t.click(t.one('confirm-no'));
    expect(t.one('confirm')).toBeNull();
    await t.click(t.one('delete'));
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteInfoPage).toHaveBeenCalledWith('p1');
  });

  it('a viewer sees every row and no controls', async () => {
    const t = await setup(PagesListPage, { roles: ['organiser_viewer'], content: { infoPages: [page('p1', 'a', 'A', { isPublished: false })] } });
    expect(texts(t.all('page-title'))).toEqual(['A']);
    for (const id of ['new-page', 'toggle-publish', 'move-up', 'delete']) expect(t.one(id), id).toBeNull();
  });

  it('hostile titles stay literal text', async () => {
    const t = await setup(PagesListPage, { content: { infoPages: [page('p1', 'a', HOSTILE)] } });
    expect(t.one('page-title')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('offline: shows the offline message and no list', async () => {
    const t = await setup(PagesListPage, { online: false, content: { infoPages: [page('p1', 'a', 'A')] } });
    expect(t.one('offline')).not.toBeNull();
    expect(t.all('page-row')).toHaveLength(0);
    expect(t.repo.listContent).not.toHaveBeenCalled();
  });
});

describe('page editor', () => {
  it('a bad slug shows its label and sends nothing', async () => {
    const t = await setup(PageEditPage);
    await t.type('field-title', 'Hello');
    await t.type('field-slug', 'Not A Slug');
    await t.type('field-body', 'Body');
    await t.submit();
    expect(t.one('error-slug')?.textContent).toContain('lower-case letters');
    expect(t.repo.createInfoPage).not.toHaveBeenCalled();
  });

  it('a blank title shows the empty label', async () => {
    const t = await setup(PageEditPage);
    await t.type('field-slug', 'ok');
    await t.type('field-body', 'Body');
    await t.submit();
    expect(t.one('error-title')?.textContent).toContain('cannot be empty');
    expect(t.repo.createInfoPage).not.toHaveBeenCalled();
  });

  it('creates a page from valid text', async () => {
    const t = await setup(PageEditPage);
    await t.type('field-title', 'Hello');
    await t.type('field-slug', 'hello');
    await t.type('field-body', '# Hi');
    await t.submit();
    expect(t.repo.createInfoPage).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { title: 'Hello', slug: 'hello', bodyMd: '# Hi' });
  });

  it('a failed save keeps the typed text and shows the reason', async () => {
    const t = await setup(PageEditPage);
    t.repo.createInfoPage.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.duplicate' } as never);
    await t.type('field-title', 'Hello');
    await t.type('field-slug', 'hello');
    await t.type('field-body', 'Typed text');
    await t.submit();
    expect(t.one('editor-error')?.textContent).toContain('already used');
    expect((t.one('field-body') as HTMLTextAreaElement).value).toBe('Typed text');
    expect((t.one('field-title') as HTMLInputElement).value).toBe('Hello');
  });

  it('a double submit sends one request', async () => {
    const t = await setup(PageEditPage);
    let release!: (v: { ok: true; value: { id: string } }) => void;
    t.repo.createInfoPage.mockImplementationOnce(() => new Promise((r) => { release = r as typeof release; }));
    await t.type('field-title', 'Hello');
    await t.type('field-slug', 'hello');
    await t.type('field-body', 'Body');
    await t.submit();
    await t.submit();
    expect(t.repo.createInfoPage).toHaveBeenCalledTimes(1);
    release({ ok: true, value: { id: 'new' } });
    await t.settle();
  });

  it('edits an existing page: fills the form from the row', async () => {
    const t = await setup(PageEditPage, { params: { id: 'p1' }, content: { infoPages: [page('p1', 'about', 'About', { bodyMd: 'Old body' })] } });
    expect((t.one('field-title') as HTMLInputElement).value).toBe('About');
    expect((t.one('field-slug') as HTMLInputElement).value).toBe('about');
    await t.type('field-title', 'About us');
    await t.submit();
    expect(t.repo.updateInfoPage).toHaveBeenCalledWith('p1', { title: 'About us', slug: 'about', bodyMd: 'Old body' });
  });

  it('an unknown page shows the not-found text', async () => {
    const t = await setup(PageEditPage, { params: { id: 'missing' } });
    expect(t.one('not-found')).not.toBeNull();
  });

  it('the preview renders hostile Markdown as text, not markup', async () => {
    const t = await setup(PageEditPage);
    await t.type('field-body', HOSTILE);
    expect(t.one('preview')?.textContent).toContain('alert(1)');
    expect(t.one('preview')?.querySelector('img, script')).toBeNull();
    expect(t.one('body-count')?.textContent).toContain('characters');
  });

  it('a viewer cannot edit the form and has no save button', async () => {
    const t = await setup(PageEditPage, { roles: ['organiser_viewer'], params: { id: 'p1' }, content: { infoPages: [page('p1', 'a', 'A')] } });
    expect(t.one('save')).toBeNull();
    expect((t.one('field-title') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('FAQ screen', () => {
  const faq = () => ({
    faqGroups: [group('g1', 'Travel', { sortOrder: 1 }), group('g2', 'Food', { sortOrder: 2, isPublished: false })],
    faqEntries: [entry('e1', 'g1', 'Where?', { sortOrder: 1 }), entry('e2', 'g1', 'When?', { sortOrder: 2 }), entry('e3', 'g2', 'Veggie?')],
  });

  it('shows groups with their questions, and the hidden-group notice for a published question in a draft group', async () => {
    const t = await setup(FaqEditPage, { content: faq() });
    expect(texts(t.all('group-title'))).toEqual(['Travel', 'Food']);
    expect(texts(t.all('entry-question'))).toEqual(['Where?', 'When?', 'Veggie?']);
    expect(t.all('group-hidden')).toHaveLength(1);
  });

  it('empty: shows the empty state', async () => {
    const t = await setup(FaqEditPage);
    expect(t.one('empty')?.textContent).toContain('There are no groups yet.');
  });

  it('moving a question sends only that group’s order', async () => {
    const t = await setup(FaqEditPage, { content: faq() });
    await t.click(t.all('move-down')[1]); // DOM order: group Travel, its two questions, group Food, its question
    expect(t.repo.reorder).toHaveBeenCalledWith('faq_entry', 'a', ['e2', 'e1']);
  });

  it('deleting a group names how many questions go with it', async () => {
    const t = await setup(FaqEditPage, { content: faq() });
    await t.click(t.all('group-delete')[0]);
    expect(t.one('confirm')?.textContent).toContain('This also deletes 2 questions in the group.');
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteFaqGroup).toHaveBeenCalledWith('g1');
  });

  it('a blank group title shows its label and sends nothing; a valid one creates', async () => {
    const t = await setup(FaqEditPage);
    await t.click(t.one('new-group'));
    await t.submit();
    expect(t.one('form-error')?.textContent).toContain('cannot be empty');
    expect(t.repo.createFaqGroup).not.toHaveBeenCalled();
    await t.type('field-group-title', 'Travel');
    await t.submit();
    expect(t.repo.createFaqGroup).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { title: 'Travel' });
  });

  it('a failed save keeps the form and its text', async () => {
    const t = await setup(FaqEditPage, { content: faq() });
    t.repo.createFaqEntry.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.not_allowed' } as never);
    await t.click(t.all('new-entry')[0]);
    await t.type('field-question', 'Q?');
    await t.type('field-answer', 'My answer');
    await t.submit();
    expect(t.one('editor-error')?.textContent).toContain('do not have permission');
    expect((t.one('field-answer') as HTMLTextAreaElement).value).toBe('My answer');
  });

  it('a double submit sends one request', async () => {
    const t = await setup(FaqEditPage);
    let release!: (v: { ok: true; value: object }) => void;
    t.repo.createFaqGroup.mockImplementationOnce(() => new Promise((r) => { release = r as typeof release; }));
    await t.click(t.one('new-group'));
    await t.type('field-group-title', 'Travel');
    await t.submit();
    await t.submit();
    expect(t.repo.createFaqGroup).toHaveBeenCalledTimes(1);
    release({ ok: true, value: {} });
    await t.settle();
  });

  it('a viewer sees every group and question and no controls', async () => {
    const t = await setup(FaqEditPage, { roles: ['organiser_viewer'], content: faq() });
    expect(t.all('faq-entry')).toHaveLength(3);
    for (const id of ['new-group', 'new-entry', 'group-edit', 'entry-edit', 'move-up', 'group-delete', 'entry-delete']) expect(t.one(id), id).toBeNull();
  });

  it('hostile questions and answers stay literal', async () => {
    const t = await setup(FaqEditPage, { content: { faqGroups: [group('g1', HOSTILE)], faqEntries: [entry('e1', 'g1', HOSTILE, { answerMd: HOSTILE })] } });
    expect(t.one('group-title')?.textContent).toBe(HOSTILE);
    expect(t.one('entry-question')?.textContent).toBe(HOSTILE);
    expect(t.host.querySelector('img, script')).toBeNull();
  });
});

describe('venues screen', () => {
  it('lists venues with the address as literal text', async () => {
    const t = await setup(VenuesEditPage, { content: { venues: [venue('v1', HOSTILE, { address: `${HOSTILE}\nLine 2`, notesMd: HOSTILE })] } });
    expect(t.one('venue-name')?.textContent).toBe(HOSTILE);
    expect(t.one('venue-address')?.textContent).toBe(`${HOSTILE}\nLine 2`);
    expect(t.host.querySelector('img, script')).toBeNull();
  });

  it('empty: shows the empty state', async () => {
    const t = await setup(VenuesEditPage);
    expect(t.one('empty')?.textContent).toContain('There are no venues yet.');
  });

  it('creates a venue and stores empty optional fields as null', async () => {
    const t = await setup(VenuesEditPage);
    await t.click(t.one('new-venue'));
    await t.type('field-name', 'Main hall');
    await t.submit();
    expect(t.repo.createVenue).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, { name: 'Main hall', address: null, notesMd: null });
  });

  it('a blank name shows its label and sends nothing', async () => {
    const t = await setup(VenuesEditPage);
    await t.click(t.one('new-venue'));
    await t.submit();
    expect(t.one('form-error')?.textContent).toContain('cannot be empty');
    expect(t.repo.createVenue).not.toHaveBeenCalled();
  });

  it('a failed save keeps the text', async () => {
    const t = await setup(VenuesEditPage);
    t.repo.createVenue.mockResolvedValueOnce({ ok: false, labelKey: 'content.error.generic' } as never);
    await t.click(t.one('new-venue'));
    await t.type('field-name', 'Main hall');
    await t.type('field-address', '1 High St');
    await t.submit();
    expect(t.one('editor-error')?.textContent).toContain('Something went wrong');
    expect((t.one('field-address') as HTMLTextAreaElement).value).toBe('1 High St');
  });

  it('publish, move and delete go through the store; a viewer has none of them', async () => {
    const t = await setup(VenuesEditPage, { content: { venues: [venue('v1', 'A', { sortOrder: 1 }), venue('v2', 'B', { sortOrder: 2 })] } });
    await t.click(t.all('toggle-publish')[0]);
    expect(t.repo.setPublished).toHaveBeenCalledWith('venue', 'v1', false);
    await t.click(t.all('move-down')[0]);
    expect(t.repo.reorder).toHaveBeenCalledWith('venue', 'a', ['v2', 'v1']);
    await t.click(t.all('delete')[0]);
    await t.click(t.one('confirm-yes'));
    expect(t.repo.deleteVenue).toHaveBeenCalledWith('v1');
    TestBed.resetTestingModule();
    const viewer = await setup(VenuesEditPage, { roles: ['organiser_viewer'], content: { venues: [venue('v1', 'A')] } });
    for (const id of ['new-venue', 'edit', 'toggle-publish', 'delete']) expect(viewer.one(id), id).toBeNull();
  });
});

describe('wording screen', () => {
  it('lists attendee wording and never the organiser screens’ own text or error messages', async () => {
    const t = await setup(WordingPage);
    const keys = texts(t.all('wording-key'));
    expect(keys).toContain('faq.title');
    expect(keys.some((k) => k?.includes('.manage.') || k?.startsWith('manage.') || k?.startsWith('content.error.') || k?.startsWith('labels.error.'))).toBe(false);
  });

  it('shows an override next to the default, and the placeholders of a key that has them', async () => {
    const t = await setup(WordingPage, { overrides: [{ eventId: 'a', key: 'faq.title', value: 'Questions' }] });
    const row = t.host.querySelector('[data-key="faq.title"]') as HTMLElement;
    expect(row.querySelector('[data-testid="wording-override"]')?.textContent).toBe('Questions');
    expect(row.querySelector('[data-testid="wording-default"]')?.textContent).toBe('Frequently asked questions');
    expect(t.all('wording-params').length).toBeGreaterThan(0);
  });

  it('the changed-only filter lists just the overridden keys', async () => {
    const t = await setup(WordingPage, { overrides: [{ eventId: 'a', key: 'faq.title', value: 'Questions' }] });
    await t.click(t.one('filter-changed'));
    expect(texts(t.all('wording-key'))).toEqual(['faq.title']);
  });

  it('saves an override, and an unknown placeholder or a blank shows its label and sends nothing', async () => {
    const t = await setup(WordingPage);
    await t.click((t.host.querySelector('[data-key="faq.title"] [data-testid="edit"]') as HTMLElement));
    await t.type('wording-field', 'Hello {{nope}}');
    (t.one('wording-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await t.settle();
    expect(t.one('form-error')?.textContent).toContain('placeholder');
    await t.type('wording-field', '   ');
    (t.one('wording-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await t.settle();
    expect(t.one('form-error')?.textContent).toContain('cannot be empty');
    expect(t.labelsRepo.saveOverride).not.toHaveBeenCalled();
    await t.type('wording-field', 'Questions');
    (t.one('wording-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await t.settle();
    expect(t.labelsRepo.saveOverride).toHaveBeenCalledWith({ organisationId: 'o', eventId: 'a' }, 'faq.title', 'Questions');
  });

  it('a failed save keeps the text', async () => {
    const t = await setup(WordingPage);
    t.labelsRepo.saveOverride.mockResolvedValueOnce({ ok: false, labelKey: 'labels.error.not_allowed' } as never);
    await t.click((t.host.querySelector('[data-key="faq.title"] [data-testid="edit"]') as HTMLElement));
    await t.type('wording-field', 'Questions');
    (t.one('wording-form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await t.settle();
    expect(t.one('editor-error')?.textContent).toContain('do not have permission');
    expect((t.one('wording-field') as HTMLTextAreaElement).value).toBe('Questions');
  });

  it('reset removes the override', async () => {
    const t = await setup(WordingPage, { overrides: [{ eventId: 'a', key: 'faq.title', value: 'Questions' }] });
    await t.click(t.one('reset'));
    expect(t.labelsRepo.resetOverride).toHaveBeenCalledWith('a', 'faq.title');
  });

  it('a viewer sees the wording and no edit or reset controls', async () => {
    const t = await setup(WordingPage, { roles: ['organiser_viewer'], overrides: [{ eventId: 'a', key: 'faq.title', value: 'Questions' }] });
    expect(t.all('wording-row').length).toBeGreaterThan(0);
    expect(t.one('edit')).toBeNull();
    expect(t.one('reset')).toBeNull();
  });

  it('offline: shows the offline message and reads nothing', async () => {
    const t = await setup(WordingPage, { online: false });
    expect(t.one('offline')).not.toBeNull();
    expect(t.labelsRepo.listOverrides).not.toHaveBeenCalled();
  });
});
