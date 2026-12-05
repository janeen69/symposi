import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { ActiveEventStore, EVENTS_REPOSITORY, FEEDBACK_REPOSITORY } from '@symposi/angular-core';
import type { FeedbackEntry, FeedbackSummary } from '@symposi/data-access';
import { FEEDBACK_LIMITS, formatInZone, type LabelKey } from '@symposi/domain';
import { ScheduleGateComponent } from './status.component';
import { useScheduleEditor } from './common';

/**
 * What the event's attendees said about its sessions, for organisers: the feedback window setting (editors save, viewers
 * read), a count and average per session, and, per session, every entry with who wrote it. Text is shown as text, never as markup.
 * Reads go through the repository (RLS decides: only organisers of the event at AAL2 get rows), with no cache.
 */
@Component({
  selector: 'sym-feedback-page',
  imports: [IonButton, ScheduleGateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input { font: inherit; padding: 6px; width: 8em; } table { border-collapse: collapse; width: 100%; } th, td { text-align: left; padding: 6px; border-bottom: 1px solid var(--ion-color-step-150, #ddd); } blockquote { margin: 4px 0; white-space: pre-wrap; }`,
  template: `
    <h2>{{ labels().t('feedback.manage.title') }}</h2>
    <p>{{ labels().t('feedback.manage.intro') }}</p>
    <sym-schedule-gate>
      <section data-testid="feedback-window">
        <form (submit)="$event.preventDefault(); saveWindow()">
          <label for="fw-hours">{{ labels().t('feedback.manage.window_label') }}</label>
          <input id="fw-hours" type="number" inputmode="numeric" step="1" [attr.min]="limits.windowMinHours" [attr.max]="limits.windowMaxHours" data-testid="field-window" [value]="windowText()" [disabled]="!canEdit()" (input)="windowText.set($any($event.target).value)" />
          <small>{{ labels().t('feedback.manage.window_help') }}</small>
          @if (windowProblem(); as key) { <p data-testid="error-window" role="alert">{{ labels().t(key) }}</p> }
          @if (canEdit()) {
            <ion-button type="submit" data-testid="save-window" [disabled]="savingWindow()">{{ savingWindow() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          }
          @if (windowSaved()) { <p data-testid="window-saved" role="status">{{ labels().t('feedback.manage.window_saved') }}</p> }
        </form>
      </section>

      @if (loadError(); as key) { <p data-testid="feedback-load-error" role="alert">{{ labels().t(key) }}</p> }

      @if (selectedSession(); as s) {
        <section data-testid="feedback-detail">
          <ion-button fill="outline" data-testid="feedback-back" (click)="show(null)">{{ labels().t('feedback.manage.back') }}</ion-button>
          <h3 data-testid="detail-title">{{ s.title }}</h3>
          <p data-testid="detail-zone">{{ labels().t('manage.sessions.time_zone', { timezone: timeZone() }) }}</p>
          @if (loadingEntries()) { <p role="status">{{ labels().t('shell.loading') }}</p> }
          @else if (entries().length === 0 && !loadError()) { <p data-testid="feedback-none">{{ labels().t('feedback.manage.none') }}</p> }
          <ul>
            @for (e of entries(); track e.userId) {
              <li data-testid="entry">
                <strong data-testid="entry-author">{{ e.authorName ?? labels().t('feedback.manage.unnamed') }}</strong>
                — <span data-testid="entry-rating">{{ e.rating }} / {{ limits.ratingMax }}</span>
                <blockquote data-testid="entry-comment">{{ e.comment ?? labels().t('feedback.manage.no_comment') }}</blockquote>
                <small data-testid="entry-submitted">{{ labels().t('feedback.manage.submitted_at') }}: {{ when(e.submittedAt) }}</small><br />
                <small data-testid="entry-received">{{ labels().t('feedback.manage.received_at') }}: {{ when(e.createdAt) }}</small>
              </li>
            }
          </ul>
        </section>
      } @else {
        <table data-testid="feedback-summary">
          <thead>
            <tr>
              <th scope="col">{{ labels().t('feedback.manage.session') }}</th>
              <th scope="col">{{ labels().t('feedback.manage.count') }}</th>
              <th scope="col">{{ labels().t('feedback.manage.average') }}</th>
            </tr>
          </thead>
          <tbody>
            @for (s of store.sessions(); track s.id) {
              <tr data-testid="feedback-row">
                <td><button type="button" data-testid="open-session" (click)="show(s.id)">{{ s.title }}</button></td>
                @if (summaryOf(s.id); as sum) {
                  <td data-testid="row-count">{{ sum.count }}</td>
                  <td data-testid="row-average">{{ sum.average }}</td>
                } @else {
                  <td colspan="2" data-testid="row-none">{{ labels().t('feedback.manage.none') }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      }
    </sym-schedule-gate>
  `,
})
export class FeedbackPage {
  private readonly editor = useScheduleEditor();
  private readonly active = inject(ActiveEventStore);
  private readonly feedback = inject(FEEDBACK_REPOSITORY);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly timeZone = this.editor.timeZone;
  protected readonly limits = FEEDBACK_LIMITS;

  protected readonly windowText = signal('');
  protected readonly windowProblem = signal<LabelKey | null>(null);
  protected readonly windowSaved = signal(false);
  protected readonly savingWindow = signal(false);

  private readonly summary = signal<FeedbackSummary[]>([]);
  protected readonly entries = signal<FeedbackEntry[]>([]);
  protected readonly loadingEntries = signal(false);
  protected readonly loadError = signal<LabelKey | null>(null);
  protected readonly selectedId = computed(() => this.params().get('sessionId'));
  protected readonly selectedSession = computed(() => this.store.sessions().find((s) => s.id === this.selectedId()) ?? null);
  private readonly bySession = computed(() => new Map(this.summary().map((s) => [s.sessionId, s])));
  private generation = 0;

  constructor() {
    // The window shows what the event has; the person's typing is not overwritten by later re-reads.
    effect(() => {
      const hours = this.active.event()?.feedbackWindowHours;
      untracked(() => { if (this.windowText() === '' && hours !== undefined) this.windowText.set(String(hours)); });
    });
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.loadSummary(id));
    });
    effect(() => {
      const eventId = this.active.event()?.id ?? null;
      const sessionId = this.selectedId();
      untracked(() => void this.loadEntries(eventId, sessionId));
    });
  }

  protected summaryOf(sessionId: string): FeedbackSummary | null {
    return this.bySession().get(sessionId) ?? null;
  }

  /** A time in the event's zone: the zone itself is named once above the entries. */
  protected when(iso: string): string {
    return formatInZone(iso, this.timeZone(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  /** Opens one session's entries, or the list again (the addresses are /e/{slug}/feedback and /e/{slug}/feedback/{session}). */
  protected show(sessionId: string | null): Promise<boolean> {
    return this.router.navigate(sessionId ? ['feedback', sessionId] : ['feedback'], { relativeTo: this.route.parent, queryParamsHandling: 'preserve' });
  }

  protected async saveWindow(): Promise<void> {
    const event = this.active.event();
    this.windowSaved.set(false);
    const text = this.windowText().trim();
    const hours = /^\d+$/.test(text) ? Number(text) : Number.NaN;
    if (!event || !Number.isInteger(hours) || hours < FEEDBACK_LIMITS.windowMinHours || hours > FEEDBACK_LIMITS.windowMaxHours) {
      this.windowProblem.set('feedback.manage.window_invalid');
      return;
    }
    this.windowProblem.set(null);
    this.savingWindow.set(true);
    const res = await this.events.setFeedbackWindow(event.id, hours);
    this.savingWindow.set(false);
    if (!res.ok) {
      this.windowProblem.set(res.labelKey);
      return;
    }
    this.windowText.set(String(res.value.feedbackWindowHours));
    this.windowSaved.set(true);
  }

  private async loadSummary(eventId: string | null): Promise<void> {
    const generation = ++this.generation;
    this.summary.set([]);
    this.loadError.set(null);
    if (!eventId) return;
    const res = await this.feedback.summary(eventId);
    if (generation !== this.generation) return;
    if (res.ok) this.summary.set(res.value);
    else this.loadError.set('feedback.manage.error.load');
  }

  private async loadEntries(eventId: string | null, sessionId: string | null): Promise<void> {
    this.entries.set([]);
    if (!eventId || !sessionId) return;
    const generation = this.generation;
    this.loadingEntries.set(true);
    const res = await this.feedback.listForSession(eventId, sessionId);
    if (generation !== this.generation || sessionId !== this.selectedId()) return;
    this.loadingEntries.set(false);
    if (res.ok) this.entries.set(res.value);
    else this.loadError.set('feedback.manage.error.load');
  }
}
