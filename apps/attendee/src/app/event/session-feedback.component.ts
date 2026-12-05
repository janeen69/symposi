import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, FeedbackStore } from '@symposi/angular-core';
import type { Session } from '@symposi/data-access';
import { FEEDBACK_LIMITS, feedbackCodeMatches, feedbackState, type LabelKey } from '@symposi/domain';

/**
 * Feedback on one session. What it offers is decided on the device by `feedbackState` from the cached session, the
 * event's feedback window and the device clock, so it works offline: nothing before the session starts, a code step
 * (the code is in the cached session) before the form, the form pre-filled for someone who has already answered,
 * and read-only once the window has closed. Everything shown is plain text.
 */
@Component({
  selector: 'sym-session-feedback',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('closed') {
        <p data-testid="feedback-closed">{{ labels().t('feedback.closed') }}</p>
      }
      @case ('closed_with_row') {
        <section data-testid="feedback-mine">
          <h2>{{ labels().t('feedback.mine') }}</h2>
          @if (own(); as o) {
            <p data-testid="feedback-mine-rating">{{ ratingText(o.rating) }}</p>
            @if (o.comment) { <p data-testid="feedback-mine-comment">{{ o.comment }}</p> }
          }
          <p data-testid="feedback-closed">{{ labels().t('feedback.closed') }}</p>
        </section>
      }
      @case ('no_code_cached') {
        <p data-testid="feedback-code-unavailable" role="status">{{ labels().t('feedback.code_unavailable') }}</p>
      }
      @case ('needs_code') { <ng-container [ngTemplateOutlet]="openState" /> }
      @case ('open_with_row') { <ng-container [ngTemplateOutlet]="openState" /> }
    }

    <ng-template #openState>
      <section data-testid="feedback">
        <h2>{{ labels().t('feedback.title') }}</h2>
        @if (own(); as o) {
          <div data-testid="feedback-mine">
            <p data-testid="feedback-mine-rating">{{ labels().t('feedback.mine') }}: {{ ratingText(o.rating) }}</p>
            @if (o.comment) { <p data-testid="feedback-mine-comment">{{ o.comment }}</p> }
          </div>
        }
        @if (sent()) { <p data-testid="feedback-sent" role="status">{{ labels().t('feedback.sent') }}</p> }
        @if (store.isPending(session().id)) { <small data-testid="feedback-pending" role="status">{{ labels().t('feedback.pending') }}</small> }
        @if (store.error(session().id); as key) { <p data-testid="feedback-error" role="alert">{{ labels().t(key) }}</p> }

        @if (!editing()) {
          <button type="button" data-testid="feedback-open" (click)="start()">{{ labels().t('feedback.open') }}</button>
        } @else if (state() === 'needs_code' && !unlocked()) {
          <form data-testid="feedback-code-form" (submit)="checkCode($event, code.value)">
            <label for="feedback-code">{{ labels().t('feedback.code_prompt') }}</label>
            <input #code id="feedback-code" data-testid="feedback-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" [attr.aria-label]="labels().t('feedback.code_label')" />
            @if (wrongCode()) { <p data-testid="feedback-code-wrong" role="alert">{{ labels().t('feedback.code_wrong') }}</p> }
            <button type="submit" data-testid="feedback-code-submit">{{ labels().t('feedback.code_submit') }}</button>
          </form>
        } @else {
          <form data-testid="feedback-form" (submit)="send($event)">
            <fieldset>
              <legend>{{ labels().t('feedback.rating') }}</legend>
              @for (r of ratings; track r) {
                <label>
                  <input type="radio" name="feedback-rating" [value]="r" [checked]="rating() === r" [attr.data-testid]="'feedback-rating-' + r" (change)="rating.set(r)" />
                  {{ ratingText(r) }}
                </label>
              }
            </fieldset>
            <label for="feedback-comment">{{ labels().t('feedback.comment') }}</label>
            <textarea id="feedback-comment" data-testid="feedback-comment" rows="4" [attr.maxlength]="max" [value]="comment()" (input)="comment.set($any($event.target).value)"></textarea>
            <small data-testid="feedback-count">{{ labels().t('feedback.comment_count', { count: '' + length(), max: '' + max }) }}</small>
            <p data-testid="feedback-notice">{{ labels().t('feedback.notice.organisers_see_name') }}</p>
            @if (problem(); as key) { <p data-testid="feedback-problem" role="alert">{{ labels().t(key) }}</p> }
            <button type="submit" data-testid="feedback-submit">{{ labels().t('feedback.submit') }}</button>
          </form>
        }
      </section>
    </ng-template>
  `,
})
export class SessionFeedbackComponent {
  readonly session = input.required<Session>();
  protected readonly store = inject(FeedbackStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);

  protected readonly ratings = [1, 2, 3, 4, 5] as const;
  protected readonly max = FEEDBACK_LIMITS.comment;

  /** The device clock, refreshed so the form opens and closes while the screen stays open. */
  private readonly now = signal(Date.now());
  protected readonly own = computed(() => this.store.own(this.session().id));
  protected readonly state = computed(() => feedbackState(this.now(), this.session(), this.active.event() ?? {}, this.own() !== null));

  protected readonly editing = signal(false);
  protected readonly unlocked = signal(false);
  protected readonly wrongCode = signal(false);
  protected readonly sent = signal(false);
  protected readonly rating = signal<number | null>(null);
  protected readonly comment = signal('');
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly length = computed(() => [...this.comment()].length);

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected ratingText(rating: number): string {
    return this.labels().t('feedback.rating_option', { rating: '' + rating });
  }

  /** Opens the code step, or, for someone who has already answered, the form with their answer in it. */
  protected start(): void {
    this.now.set(Date.now());
    const mine = this.own();
    this.rating.set(mine?.rating ?? null);
    this.comment.set(mine?.comment ?? '');
    this.problem.set(null);
    this.wrongCode.set(false);
    this.sent.set(false);
    this.editing.set(true);
  }

  /** The code is compared on the device with the one in the cached session; a wrong code never opens the form. */
  protected checkCode(event: Event, typed: string): void {
    event.preventDefault();
    if (feedbackCodeMatches(typed, this.session().feedbackCode)) {
      this.wrongCode.set(false);
      this.unlocked.set(true);
    } else {
      this.wrongCode.set(true);
    }
  }

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    const result = await this.store.submit(this.session().id, { rating: this.rating(), comment: this.comment() });
    if (!result.ok) {
      this.problem.set(result.labelKey);
      return;
    }
    this.problem.set(null);
    this.editing.set(false);
    this.sent.set(true);
  }
}
