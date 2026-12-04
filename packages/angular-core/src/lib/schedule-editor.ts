import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import type { LabelKey, ScheduleKind } from '@symposi/domain';
import type { Result, Room, Schedule, Session, SessionSpeaker, SessionType, Speaker, Track } from '@symposi/data-access';
import { ActiveEventStore } from './active-event';
import { EMPTY_SCHEDULE } from './cached-reads';
import type { EditorState } from './content-editor';
import { NETWORK } from './network';
import { SCHEDULE_REPOSITORY } from './symposi';

type ListKind = Exclude<ScheduleKind, 'session' | 'speaker'>;
type SessionInput = Parameters<import('@symposi/data-access').ScheduleRepository['createSession']>[1];
type SessionPatch = Parameters<import('@symposi/data-access').ScheduleRepository['updateSession']>[1];
type SpeakerInput = { name: string; jobTitle?: string | null; company?: string | null; bioMd?: string | null };

const byOrder = <T extends { sortOrder: number; createdAt: string; id: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

/**
 * The open event's whole schedule for the organiser screens: every row, published or not, and the
 * writes that change it. Online-only like `ContentEditorStore`: one write at a time, no request
 * offline, rows read again after each success, everything reset when another event opens.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleEditorStore {
  private readonly repo = inject(SCHEDULE_REPOSITORY);
  private readonly active = inject(ActiveEventStore);
  private readonly network = inject(NETWORK);

  private readonly rows = signal<Schedule>(EMPTY_SCHEDULE);
  private eventId: string | null = null;
  private generation = 0;
  private inFlight: Promise<Result<unknown>> | null = null;

  readonly state = signal<EditorState>('loading');
  readonly busy = signal(false);
  readonly error = signal<LabelKey | null>(null);

  readonly tracks = computed<Track[]>(() => byOrder(this.rows().tracks));
  readonly rooms = computed<Room[]>(() => byOrder(this.rows().rooms));
  readonly sessionTypes = computed<SessionType[]>(() => byOrder(this.rows().sessionTypes));
  readonly speakers = computed<Speaker[]>(() => byOrder(this.rows().speakers));
  /** In time order, then by title. */
  readonly sessions = computed<Session[]>(() => [...this.rows().sessions].sort((a, b) => a.startAt.localeCompare(b.startAt) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)));
  readonly sessionSpeakers = computed<SessionSpeaker[]>(() => this.rows().sessionSpeakers);

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    }, { injector });
  }

  /** The speakers of one session, in the order they were set. */
  speakersOf(sessionId: string): Speaker[] {
    const byId = new Map(this.rows().speakers.map((s) => [s.id, s]));
    return this.rows().sessionSpeakers
      .filter((l) => l.sessionId === sessionId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((l) => byId.get(l.speakerId))
      .filter((s): s is Speaker => !!s);
  }

  async reload(): Promise<void> {
    const id = this.eventId;
    if (!id) return;
    const generation = this.generation;
    if (!this.network.isOnline()) {
      this.state.set('offline');
      return;
    }
    const res = await this.repo.listSchedule(id);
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

  createTrack(input: { name: string }) { return this.write((s) => this.repo.createTrack(s, input)); }
  updateTrack(id: string, patch: { name?: string }) { return this.write(() => this.repo.updateTrack(id, patch)); }
  createSessionType(input: { name: string }) { return this.write((s) => this.repo.createSessionType(s, input)); }
  updateSessionType(id: string, patch: { name?: string }) { return this.write(() => this.repo.updateSessionType(id, patch)); }
  createRoom(input: { name: string; venueId?: string | null }) { return this.write((s) => this.repo.createRoom(s, input)); }
  updateRoom(id: string, patch: { name?: string; venueId?: string | null }) { return this.write(() => this.repo.updateRoom(id, patch)); }
  createSpeaker(input: SpeakerInput) { return this.write((s) => this.repo.createSpeaker(s, input)); }
  updateSpeaker(id: string, patch: Partial<SpeakerInput>) { return this.write(() => this.repo.updateSpeaker(id, patch)); }
  createSession(input: SessionInput) { return this.write((s) => this.repo.createSession(s, input)); }
  updateSession(id: string, patch: SessionPatch) { return this.write(() => this.repo.updateSession(id, patch)); }
  setSessionSpeakers(sessionId: string, speakerIds: string[]) { return this.write(() => this.repo.setSessionSpeakers(sessionId, speakerIds)); }
  setPublished(kind: 'speaker' | 'session', id: string, isPublished: boolean) { return this.write(() => this.repo.setPublished(kind, id, isPublished)); }

  remove(kind: ScheduleKind, id: string) {
    const ops = {
      track: () => this.repo.deleteTrack(id), room: () => this.repo.deleteRoom(id), session_type: () => this.repo.deleteSessionType(id),
      speaker: () => this.repo.deleteSpeaker(id), session: () => this.repo.deleteSession(id),
    };
    return this.write(ops[kind]);
  }

  reorder(kind: ListKind | 'speaker', ids: string[]) {
    return this.write((s) => this.repo.reorder(kind, s.eventId, ids));
  }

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
    this.rows.set(EMPTY_SCHEDULE);
    this.error.set(null);
    this.busy.set(false);
    this.inFlight = null;
    this.state.set('loading');
    if (id) await this.reload();
  }
}
