import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { FEEDBACK_REPOSITORY, MarkdownComponent } from '@symposi/angular-core';
import { SCHEDULE_LIMITS, utcToZonedLocal, validateScheduleFields, zonedLocalToUtc, type LabelKey } from '@symposi/domain';
import { characters, ConfirmDeleteComponent, MoveButtonsComponent, moved, problemKey } from './editor-bits';
import { ScheduleGateComponent } from './status.component';
import { useScheduleEditor } from './common';

/**
 * Creates (`sessions/new`) or edits (`sessions/:id`) a session. Times are typed in the event's time zone and
 * stored as UTC. Only this event's rooms, tracks, types and speakers are offered. Speakers keep the order shown here.
 * The typed text stays in the form when a save fails.
 */
@Component({
  selector: 'sym-session-edit-page',
  imports: [IonButton, MarkdownComponent, ScheduleGateComponent, ConfirmDeleteComponent, MoveButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input, textarea, select { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } textarea { min-height: 10em; }`,
  template: `
    <h2>{{ id() ? labels().t('manage.common.edit') : labels().t('manage.sessions.new') }}</h2>
    <sym-schedule-gate>
      @if (id() && !existing()) {
        <p data-testid="not-found">{{ labels().t('manage.sessions.not_found') }}</p>
      } @else {
        <p data-testid="time-zone">{{ labels().t('manage.sessions.time_zone', { timezone: timeZone() }) }}</p>
        <form data-testid="session-form" (submit)="$event.preventDefault(); save()">
          <label for="se-title">{{ labels().t('manage.sessions.field_title') }}</label>
          <input id="se-title" data-testid="field-title" [value]="title()" [disabled]="!canEdit()" (input)="title.set($any($event.target).value)" />
          @if (problems()['title']; as key) { <p data-testid="error-title" role="alert">{{ labels().t(key) }}</p> }

          <label for="se-start">{{ labels().t('manage.sessions.field_start') }}</label>
          <input id="se-start" type="datetime-local" data-testid="field-start" [value]="start()" [disabled]="!canEdit()" (input)="start.set($any($event.target).value)" />
          <label for="se-end">{{ labels().t('manage.sessions.field_end') }}</label>
          <input id="se-end" type="datetime-local" data-testid="field-end" [value]="end()" [disabled]="!canEdit()" (input)="end.set($any($event.target).value)" />
          @if (problems()['startAt'] ?? problems()['endAt']; as key) { <p data-testid="error-time" role="alert">{{ labels().t(key) }}</p> }

          <label for="se-room">{{ labels().t('manage.sessions.field_room') }}</label>
          <select id="se-room" data-testid="field-room" [disabled]="!canEdit()" (change)="roomId.set($any($event.target).value)">
            <option value="" [selected]="roomId() === ''">{{ labels().t('manage.sessions.none') }}</option>
            @for (r of store.rooms(); track r.id) { <option [value]="r.id" [selected]="roomId() === r.id">{{ r.name }}</option> }
          </select>
          <label for="se-track">{{ labels().t('manage.sessions.field_track') }}</label>
          <select id="se-track" data-testid="field-track" [disabled]="!canEdit()" (change)="trackId.set($any($event.target).value)">
            <option value="" [selected]="trackId() === ''">{{ labels().t('manage.sessions.none') }}</option>
            @for (t of store.tracks(); track t.id) { <option [value]="t.id" [selected]="trackId() === t.id">{{ t.name }}</option> }
          </select>
          <label for="se-type">{{ labels().t('manage.sessions.field_type') }}</label>
          <select id="se-type" data-testid="field-type" [disabled]="!canEdit()" (change)="typeId.set($any($event.target).value)">
            <option value="" [selected]="typeId() === ''">{{ labels().t('manage.sessions.none') }}</option>
            @for (t of store.sessionTypes(); track t.id) { <option [value]="t.id" [selected]="typeId() === t.id">{{ t.name }}</option> }
          </select>

          <label for="se-abstract">{{ labels().t('manage.sessions.field_abstract') }}</label>
          <textarea id="se-abstract" data-testid="field-abstract" [value]="abstract()" [disabled]="!canEdit()" (input)="abstract.set($any($event.target).value)"></textarea>
          <small data-testid="abstract-count">{{ count() }}</small>
          @if (problems()['abstractMd']; as key) { <p data-testid="error-abstract" role="alert">{{ labels().t(key) }}</p> }

          <h3>{{ labels().t('manage.sessions.field_speakers') }}</h3>
          @if (speakerIds().length === 0) { <p data-testid="no-speakers">{{ labels().t('manage.sessions.no_speakers') }}</p> }
          <ol>
            @for (sid of speakerIds(); track sid; let i = $index; let first = $first; let last = $last) {
              <li data-testid="session-speaker">
                <span data-testid="speaker-name">{{ speakerName(sid) }}</span>
                @if (canEdit()) {
                  <sym-move-buttons [labels]="labels()" [first]="first" [last]="last" (up)="moveSpeaker(i, -1)" (down)="moveSpeaker(i, 1)" />
                  <ion-button size="small" fill="clear" data-testid="remove-speaker" (click)="removeSpeaker(sid)">{{ labels().t('manage.sessions.remove_speaker') }}</ion-button>
                }
              </li>
            }
          </ol>
          @if (canEdit() && available().length > 0) {
            <select data-testid="add-speaker" [attr.aria-label]="labels().t('manage.sessions.add_speaker')" (change)="addSpeaker($any($event.target))">
              <option value="">{{ labels().t('manage.sessions.add_speaker') }}</option>
              @for (s of available(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
            </select>
          }

          @if (canEdit()) {
            <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
            @if (existing(); as row) {
              <ion-button fill="outline" data-testid="toggle-publish" [disabled]="store.busy()" (click)="store.setPublished('session', row.id, !row.isPublished)">
                {{ row.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
              </ion-button>
              <ion-button fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(true)">{{ labels().t('manage.common.delete') }}</ion-button>
              @if (confirming()) {
                <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.common.delete_body')" [busy]="store.busy()" (confirmed)="remove()" (cancelled)="confirming.set(false)" />
              }
            }
          }
          <ion-button fill="outline" data-testid="back" (click)="back()">{{ labels().t('manage.common.back') }}</ion-button>
          @if (saved()) { <p data-testid="saved" role="status">{{ labels().t('manage.common.saved') }}</p> }
        </form>
        @if (existing(); as row) {
          <section data-testid="feedback-code-section">
            <h3>{{ labels().t('feedback.manage.code_label') }}</h3>
            <p><strong data-testid="feedback-code">{{ row.feedbackCode }}</strong></p>
            <small>{{ labels().t('feedback.manage.code_help') }}</small>
            @if (canEdit()) {
              <ion-button size="small" fill="outline" data-testid="renew-code" [disabled]="renewing()" (click)="renewCode(row.id)">{{ labels().t('feedback.manage.code_renew') }}</ion-button>
            }
            @if (codeRenewed()) { <p data-testid="code-renewed" role="status">{{ labels().t('feedback.manage.code_renewed') }}</p> }
            @if (codeError(); as key) { <p data-testid="code-error" role="alert">{{ labels().t(key) }}</p> }
          </section>
        }
        <h3>{{ labels().t('manage.common.preview') }}</h3>
        <article data-testid="preview"><sym-markdown [source]="abstract()" /></article>
      }
    </sym-schedule-gate>
  `,
})
export class SessionEditPage {
  private readonly editor = useScheduleEditor();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly feedback = inject(FEEDBACK_REPOSITORY);
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly timeZone = this.editor.timeZone;

  protected readonly id = signal<string | null>(this.route.snapshot.paramMap.get('id'));
  protected readonly existing = computed(() => this.store.sessions().find((s) => s.id === this.id()) ?? null);
  protected readonly title = signal('');
  protected readonly abstract = signal('');
  protected readonly start = signal('');
  protected readonly end = signal('');
  protected readonly roomId = signal('');
  protected readonly trackId = signal('');
  protected readonly typeId = signal('');
  protected readonly speakerIds = signal<string[]>([]);
  protected readonly problems = signal<Record<string, LabelKey>>({});
  protected readonly saved = signal(false);
  protected readonly confirming = signal(false);
  protected readonly renewing = signal(false);
  protected readonly codeRenewed = signal(false);
  protected readonly codeError = signal<LabelKey | null>(null);
  protected readonly count = computed(() => characters(this.labels(), this.abstract(), SCHEDULE_LIMITS.sessionAbstract));
  protected readonly available = computed(() => this.store.speakers().filter((s) => !this.speakerIds().includes(s.id)));
  private loaded = false;

  constructor() {
    // Fill the form once, from the row when it arrives; later re-reads (after a save) must not overwrite what is typed.
    effect(() => {
      const row = this.existing();
      untracked(() => {
        if (!row || this.loaded) return;
        this.loaded = true;
        this.title.set(row.title);
        this.abstract.set(row.abstractMd ?? '');
        this.start.set(utcToZonedLocal(row.startAt, this.timeZone()) ?? '');
        this.end.set(utcToZonedLocal(row.endAt, this.timeZone()) ?? '');
        this.roomId.set(row.roomId ?? '');
        this.trackId.set(row.trackId ?? '');
        this.typeId.set(row.sessionTypeId ?? '');
        this.speakerIds.set(this.store.speakersOf(row.id).map((s) => s.id));
      });
    });
  }

  protected speakerName(id: string): string {
    return this.store.speakers().find((s) => s.id === id)?.name ?? '';
  }

  protected addSpeaker(select: HTMLSelectElement): void {
    const id = select.value;
    select.value = '';
    if (id && !this.speakerIds().includes(id)) this.speakerIds.update((ids) => [...ids, id]);
  }

  protected removeSpeaker(id: string): void {
    this.speakerIds.update((ids) => ids.filter((i) => i !== id));
  }

  protected moveSpeaker(index: number, by: -1 | 1): void {
    const next = moved(this.speakerIds(), index, by);
    if (next) this.speakerIds.set(next);
  }

  protected async save(): Promise<void> {
    this.saved.set(false);
    const startAt = zonedLocalToUtc(this.start(), this.timeZone());
    const endAt = zonedLocalToUtc(this.end(), this.timeZone());
    const abstractMd = this.abstract().trim() === '' ? null : this.abstract();
    const check = validateScheduleFields('session', { title: this.title(), abstractMd, startAt: startAt ?? '', endAt: endAt ?? '' });
    if (!check.ok) {
      this.problems.set({ [check.field]: problemKey(check.reason as never) });
      return;
    }
    this.problems.set({});
    const fields = { title: this.title(), abstractMd, startAt: startAt as string, endAt: endAt as string, roomId: this.roomId() || null, trackId: this.trackId() || null, sessionTypeId: this.typeId() || null };
    const id = this.id();
    const res = id ? await this.store.updateSession(id, fields) : await this.store.createSession(fields);
    if (!res.ok) return; // the store shows the reason; the text stays
    const sessionId = id ?? (res.value as { id: string }).id;
    const before = this.store.speakersOf(sessionId).map((s) => s.id);
    const now = this.speakerIds();
    if (!id || before.length !== now.length || before.some((s, i) => s !== now[i])) {
      const linked = await this.store.setSessionSpeakers(sessionId, now);
      if (!linked.ok) {
        this.loaded = true; // what is typed stays, whatever the re-read brings
        this.id.set(sessionId); // the session exists now: another press saves it again, not creates a second one
        return;
      }
    }
    // A new session goes back to the list, where the new row shows; an edited one stays, with a confirmation.
    if (!id) await this.back();
    else this.saved.set(true);
  }

  /** Replaces the session's feedback code with a newly generated one. The typed text of the form is left alone. */
  protected async renewCode(sessionId: string): Promise<void> {
    this.codeRenewed.set(false);
    this.codeError.set(null);
    this.renewing.set(true);
    const res = await this.feedback.regenerateCode(sessionId);
    this.renewing.set(false);
    if (!res.ok) {
      this.codeError.set(res.labelKey);
      return;
    }
    await this.store.reload();
    this.codeRenewed.set(true);
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    if (id && (await this.store.remove('session', id)).ok) await this.back();
  }

  protected back(): Promise<boolean> {
    return this.router.navigate(['..'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }
}
