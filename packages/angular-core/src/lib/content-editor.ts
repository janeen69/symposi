import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { sortContent } from '@symposi/content';
import type { ContentKind, LabelKey } from '@symposi/domain';
import type { EventContent, FaqEntry, FaqGroup, InfoPage, Venue } from '@symposi/data-access';
import type { Result } from '@symposi/data-access';
import { ActiveEventStore } from './active-event';
import { EMPTY_CONTENT } from './cached-reads';
import { NETWORK } from './network';
import { CONTENT_REPOSITORY } from './symposi';

export type EditorState = 'loading' | 'ready' | 'offline' | 'error';

/**
 * The open event's content for the organiser screens: every row, published or not (RLS lets
 * organisers read all), and the writes that change it. Manage is online-only, so nothing is cached:
 * after every successful write the rows are read again, so the lists always show what the database holds.
 *
 * It follows the open event by itself and empties when another one (or none) opens, and ignores
 * answers that arrive for an event that is no longer open. Writes go through the repository, so
 * RLS decides; a refusal comes back as a label key and nothing is changed here.
 */
@Injectable({ providedIn: 'root' })
export class ContentEditorStore {
  private readonly repo = inject(CONTENT_REPOSITORY);
  private readonly active = inject(ActiveEventStore);
  private readonly network = inject(NETWORK);

  private readonly rows = signal<EventContent>(EMPTY_CONTENT);
  private eventId: string | null = null;
  private generation = 0;
  private inFlight: Promise<Result<unknown>> | null = null;

  readonly state = signal<EditorState>('loading');
  /** A write is running: controls are disabled, and a second press repeats nothing. */
  readonly busy = signal(false);
  /** The label key of the last failed write or read; null when it went well. Cleared by the next write. */
  readonly error = signal<LabelKey | null>(null);

  readonly pages = computed<InfoPage[]>(() => sortContent(this.rows().infoPages));
  readonly groups = computed<FaqGroup[]>(() => sortContent(this.rows().faqGroups));
  readonly entries = computed<FaqEntry[]>(() => sortContent(this.rows().faqEntries));
  readonly venues = computed<Venue[]>(() => sortContent(this.rows().venues));

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector });
  }

  /** The entries of one group, in order. */
  entriesOf(groupId: string): FaqEntry[] {
    return this.entries().filter((e) => e.groupId === groupId);
  }

  /** Reads everything of the open event again. */
  async reload(): Promise<void> {
    const id = this.eventId;
    if (!id) return;
    const generation = this.generation;
    if (!this.network.isOnline()) {
      this.state.set('offline');
      return;
    }
    const res = await this.repo.listContent(id);
    if (generation !== this.generation) return;
    if (res.ok) {
      this.rows.set(res.value);
      this.state.set('ready');
    } else {
      this.error.set(res.labelKey);
      if (this.state() !== 'ready') this.state.set('error');
    }
  }

  // ------------------------------------------------------------------------- writes

  createPage(input: { slug: string; title: string; bodyMd: string }) { return this.write((s) => this.repo.createInfoPage(s, input)); }
  updatePage(id: string, patch: { slug?: string; title?: string; bodyMd?: string }) { return this.write(() => this.repo.updateInfoPage(id, patch)); }
  createGroup(input: { title: string }) { return this.write((s) => this.repo.createFaqGroup(s, input)); }
  updateGroup(id: string, patch: { title?: string }) { return this.write(() => this.repo.updateFaqGroup(id, patch)); }
  createEntry(input: { groupId: string; question: string; answerMd: string }) { return this.write((s) => this.repo.createFaqEntry(s, input)); }
  updateEntry(id: string, patch: { groupId?: string; question?: string; answerMd?: string }) { return this.write(() => this.repo.updateFaqEntry(id, patch)); }
  createVenue(input: { name: string; address?: string | null; notesMd?: string | null }) { return this.write((s) => this.repo.createVenue(s, input)); }
  updateVenue(id: string, patch: { name?: string; address?: string | null; notesMd?: string | null }) { return this.write(() => this.repo.updateVenue(id, patch)); }

  setPublished(kind: ContentKind, id: string, isPublished: boolean) { return this.write(() => this.repo.setPublished(kind, id, isPublished)); }

  remove(kind: ContentKind, id: string) {
    const ops = { faq_group: () => this.repo.deleteFaqGroup(id), faq_entry: () => this.repo.deleteFaqEntry(id), venue: () => this.repo.deleteVenue(id), info_page: () => this.repo.deleteInfoPage(id) };
    return this.write(ops[kind]);
  }

  /** Gives the rows of `ids` the order of the list. Not atomic (see the repository): the rows are read again afterwards, so the list shows the real order. */
  reorder(kind: ContentKind, ids: string[]) {
    return this.write((s) => this.repo.reorder(kind, s.eventId, ids));
  }

  /**
   * Runs one write at a time. A second call while one runs gets the running one's result instead of
   * making another request (a double press sends one). Offline it makes no request. On success the rows are read again.
   */
  private write<T>(op: (scope: { organisationId: string; eventId: string }) => Promise<Result<T>>): Promise<Result<T>> {
    if (this.inFlight) return this.inFlight as Promise<Result<T>>;
    const event = this.active.event();
    if (!event) return Promise.resolve({ ok: false, labelKey: 'content.error.generic' });
    if (!this.network.isOnline()) {
      this.error.set('shell.offline.title');
      return Promise.resolve({ ok: false, labelKey: 'shell.offline.title' });
    }
    const generation = this.generation;
    this.error.set(null);
    this.busy.set(true);
    const run = (async (): Promise<Result<T>> => {
      try {
        const res = await op({ organisationId: event.organisationId, eventId: event.id });
        if (generation !== this.generation) return res;
        if (res.ok) await this.reload();
        else this.error.set(res.labelKey);
        return res;
      } finally {
        this.busy.set(false);
        this.inFlight = null;
      }
    })();
    this.inFlight = run;
    return run;
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    this.eventId = id;
    this.generation++;
    this.rows.set(EMPTY_CONTENT); // nothing of the previous event stays
    this.error.set(null);
    this.busy.set(false);
    this.inFlight = null;
    this.state.set('loading');
    if (id) await this.reload();
  }
}
