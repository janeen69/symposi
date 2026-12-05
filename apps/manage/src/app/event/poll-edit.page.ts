import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { POLL_LIMITS, POLL_STATUSES, utcToZonedLocal, validatePollInput, zonedLocalToUtc, formatInZone, pollOpensAt, type LabelKey, type PollResultsVisibility, type PollStatus, POLL_RESULTS_VISIBILITIES } from '@symposi/domain';
import { ConfirmDeleteComponent, MoveButtonsComponent, moved } from './editor-bits';
import { PollGateComponent } from './status.component';
import { POLL_STATUS_LABEL } from './polls-list.page';
import { usePollEditor } from './common';

type Answer = { key: number; id: string | null; label: string; original: string };

const SET_LABEL: Record<PollStatus, LabelKey> = {
  draft: 'polls.manage.set_draft',
  published: 'polls.manage.set_published',
  ended: 'polls.manage.set_ended',
  archived: 'polls.manage.set_archived',
};
const EFFECT_LABEL: Record<PollStatus, LabelKey> = {
  draft: 'polls.manage.effect.draft',
  published: 'polls.manage.effect.published',
  ended: 'polls.manage.effect.ended',
  archived: 'polls.manage.effect.archived',
};
const RESULTS_LABEL: Record<PollResultsVisibility, LabelKey> = {
  never: 'polls.manage.results.never',
  after_close: 'polls.manage.results.after_close',
  after_vote: 'polls.manage.results.after_vote',
  always: 'polls.manage.results.always',
};

/**
 * Creates (`polls/new`) or edits (`polls/:id`) a poll: question, ordered answers, linked session, times typed in the
 * event's zone, settings, and the state. Answers are frozen from the first publish (wording can still be corrected).
 * Organisers see totals, never who voted. The typed text stays in the form when a save fails.
 */
@Component({
  selector: 'sym-poll-edit-page',
  imports: [IonButton, PollGateComponent, ConfirmDeleteComponent, MoveButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input:not([type='checkbox']), select { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } .check { font-weight: 400; }`,
  template: `
    <h2>{{ id() ? labels().t('polls.manage.edit') : labels().t('polls.manage.new') }}</h2>
    <sym-poll-gate>
      @if (id() && !existing()) {
        <p data-testid="not-found">{{ labels().t('polls.error.not_found') }}</p>
      } @else {
        <p data-testid="time-zone">{{ labels().t('schedule.time_zone', { timezone: timeZone() }) }}</p>
        <form data-testid="poll-form" (submit)="$event.preventDefault(); save()">
          <label for="pe-question">{{ labels().t('polls.manage.question') }}</label>
          <input id="pe-question" data-testid="field-question" [value]="question()" [disabled]="!canEdit()" (input)="question.set($any($event.target).value)" />

          <h3>{{ labels().t('polls.manage.options') }}</h3>
          @if (locked()) { <p data-testid="options-locked">{{ labels().t('polls.manage.options_locked') }}</p> }
          <ol>
            @for (a of answers(); track a.key; let i = $index; let first = $first; let last = $last) {
              <li data-testid="answer-row">
                <input data-testid="answer-field" [attr.aria-label]="labels().t('polls.manage.option_label', { number: i + 1 })" [value]="a.label" [disabled]="!canEdit()" (input)="setAnswer(i, $any($event.target).value)" />
                @if (canEdit() && !locked()) {
                  <sym-move-buttons [labels]="labels()" [first]="first" [last]="last" (up)="move(i, -1)" (down)="move(i, 1)" />
                  <ion-button size="small" fill="clear" data-testid="remove-answer" (click)="removeAnswer(i)">{{ labels().t('polls.manage.option_remove') }}</ion-button>
                }
              </li>
            }
          </ol>
          @if (canEdit() && !locked() && answers().length < limits.optionsMax) {
            <ion-button size="small" fill="outline" data-testid="add-answer" (click)="addAnswer()">{{ labels().t('polls.manage.option_add') }}</ion-button>
          }

          <label for="pe-session">{{ labels().t('polls.manage.session') }}</label>
          <select id="pe-session" data-testid="field-session" [disabled]="!canEdit()" (change)="sessionId.set($any($event.target).value)">
            <option value="" [selected]="sessionId() === ''">{{ labels().t('polls.manage.session_none') }}</option>
            @for (s of schedule.sessions(); track s.id) { <option [value]="s.id" [selected]="sessionId() === s.id">{{ s.title }}</option> }
          </select>

          <label for="pe-start">{{ labels().t('polls.manage.start_at') }}</label>
          <input id="pe-start" type="datetime-local" data-testid="field-start" [value]="start()" [disabled]="!canEdit()" (input)="start.set($any($event.target).value)" />
          <small>{{ labels().t('polls.manage.start_help') }}</small>
          <label for="pe-end">{{ labels().t('polls.manage.end_at') }}</label>
          <input id="pe-end" type="datetime-local" data-testid="field-end" [value]="end()" [disabled]="!canEdit()" (input)="end.set($any($event.target).value)" />
          <small>{{ labels().t('polls.manage.end_help') }}</small>

          <label class="check"><input type="checkbox" data-testid="field-change" [checked]="allowChange()" [disabled]="!canEdit()" (change)="allowChange.set($any($event.target).checked)" /> {{ labels().t('polls.manage.allow_change') }}</label>

          <label for="pe-results">{{ labels().t('polls.manage.results_visibility') }}</label>
          <select id="pe-results" data-testid="field-results" [disabled]="!canEdit()" (change)="results.set($any($event.target).value)">
            @for (r of resultsOptions; track r) { <option [value]="r" [selected]="results() === r">{{ labels().t(resultsLabel[r]) }}</option> }
          </select>

          @if (problem(); as key) { <p data-testid="form-error" role="alert">{{ labels().t(key) }}</p> }
          @if (canEdit()) {
            <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          }
          <ion-button fill="outline" data-testid="back" (click)="back()">{{ labels().t('manage.common.back') }}</ion-button>
          @if (saved()) { <p data-testid="saved" role="status">{{ labels().t('polls.manage.saved') }}</p> }
        </form>

        @if (existing(); as row) {
          <section data-testid="state-section">
            <h3>{{ labels().t('polls.manage.status_label') }}: <span data-testid="current-state">{{ labels().t(statusLabel[row.status]) }}</span></h3>
            <p data-testid="opens-line">{{ opensLine() }}</p>
            @if (canEdit()) {
              <ul>
                @for (s of targets(); track s) {
                  <li data-testid="state-move">
                    <ion-button size="small" fill="outline" [attr.data-testid]="'set-' + s" [disabled]="store.busy()" (click)="choose(s)">{{ labels().t(setLabel(s)) }}</ion-button>
                    <small data-testid="effect">{{ labels().t(effectLabel[s]) }}</small>
                  </li>
                }
              </ul>
              @if (keptWarning(); as count) { <p data-testid="votes-kept" role="status">{{ labels().t('polls.manage.votes_kept', { count }) }}</p> }
              @if (reopening()) {
                <div data-testid="reopen-prompt" role="group" [attr.aria-label]="labels().t('polls.manage.reopen_confirm')">
                  <p>{{ labels().t('polls.manage.reopen_end_passed') }}</p>
                  <label for="pe-reopen-end">{{ labels().t('polls.manage.end_at') }}</label>
                  <input id="pe-reopen-end" type="datetime-local" data-testid="reopen-end" [value]="reopenEnd()" (input)="reopenEnd.set($any($event.target).value)" />
                  <ion-button size="small" data-testid="reopen-confirm" [disabled]="store.busy()" (click)="reopen()">{{ labels().t('polls.manage.reopen_confirm') }}</ion-button>
                  <ion-button size="small" fill="outline" data-testid="reopen-cancel" (click)="reopening.set(false)">{{ labels().t('manage.common.cancel') }}</ion-button>
                </div>
              }
            }
          </section>

          <section data-testid="totals" [attr.aria-label]="labels().t('polls.manage.totals')">
            <h3>{{ labels().t('polls.manage.totals') }}</h3>
            @if (totals(); as rows) {
              <ul>
                @for (r of rows; track r.id) { <li data-testid="total-row"><span data-testid="total-label">{{ r.label }}</span>{{ ' ' }}<span data-testid="total-votes">{{ labels().t('polls.results.votes', { count: r.votes }) }}</span></li> }
              </ul>
              <p data-testid="total-all">{{ labels().t('polls.manage.total_votes', { count: totalVotes() }) }}</p>
            }
          </section>

          @if (canEdit()) {
            <ion-button fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(true)">{{ labels().t('polls.manage.delete') }}</ion-button>
            @if (confirming()) {
              <sym-confirm-delete [labels]="labels()" [body]="labels().t('polls.manage.delete_confirm', { count: totalVotes() })" [busy]="store.busy()" (confirmed)="remove()" (cancelled)="confirming.set(false)" />
            }
          }
        }
      }
    </sym-poll-gate>
  `,
})
export class PollEditPage {
  private readonly editor = usePollEditor();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly store = this.editor.store;
  protected readonly schedule = this.editor.schedule;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly timeZone = this.editor.timeZone;
  protected readonly limits = POLL_LIMITS;
  protected readonly statusLabel = POLL_STATUS_LABEL;
  protected readonly effectLabel = EFFECT_LABEL;
  protected readonly resultsLabel = RESULTS_LABEL;
  protected readonly resultsOptions = POLL_RESULTS_VISIBILITIES;
  protected readonly setLabel = (s: PollStatus) => SET_LABEL[s];

  protected readonly id = signal<string | null>(this.route.snapshot.paramMap.get('id'));
  protected readonly existing = computed(() => (this.id() ? this.store.poll(this.id() as string) : null));
  /** From the first publish the answers cannot be added, removed or moved. */
  protected readonly locked = computed(() => !!this.existing()?.publishedAt);
  protected readonly question = signal('');
  protected readonly answers = signal<Answer[]>([{ key: 0, id: null, label: '', original: '' }, { key: 1, id: null, label: '', original: '' }]);
  protected readonly sessionId = signal('');
  protected readonly start = signal('');
  protected readonly end = signal('');
  protected readonly allowChange = signal(false);
  protected readonly results = signal<PollResultsVisibility>('never');
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly saved = signal(false);
  protected readonly confirming = signal(false);
  protected readonly reopening = signal(false);
  protected readonly reopenEnd = signal('');
  private nextKey = 2;
  private loaded = false;

  protected readonly totals = computed(() => {
    const id = this.id();
    const raw = id ? this.store.totalsOf(id) : null;
    if (!raw || !id) return null;
    return this.store.optionsOf(id).map((o) => ({ id: o.id, label: o.label, votes: raw.find((t) => t.optionId === o.id)?.votes ?? 0 }));
  });
  protected readonly totalVotes = computed(() => (this.totals() ?? []).reduce((n, t) => n + t.votes, 0));
  protected readonly targets = computed(() => POLL_STATUSES.filter((s) => s !== this.existing()?.status));
  /** A draft or archived poll that has votes: they are kept, hidden from attendees, and return if the poll is published again. */
  protected readonly keptWarning = computed(() => {
    const status = this.existing()?.status;
    return (status === 'draft' || status === 'archived') && this.totalVotes() > 0 ? this.totalVotes() : 0;
  });
  protected readonly opensLine = computed(() => {
    const row = this.existing();
    const at = row ? pollOpensAt(row) : null;
    if (!row) return '';
    if (at === null) return this.labels().t('polls.manage.opens_now');
    return this.labels().t('polls.manage.opens_at', { time: formatInZone(new Date(at).toISOString(), this.timeZone(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) });
  });

  constructor() {
    // Fill the form once, from the row when it arrives; later re-reads (after a save) must not overwrite what is typed.
    effect(() => {
      const row = this.existing();
      untracked(() => {
        if (!row || this.loaded) return;
        this.loaded = true;
        this.question.set(row.question);
        this.answers.set(this.store.optionsOf(row.id).map((o) => ({ key: this.nextKey++, id: o.id, label: o.label, original: o.label })));
        this.sessionId.set(row.sessionId ?? '');
        this.start.set((row.startAt ? utcToZonedLocal(row.startAt, this.timeZone()) : null) ?? '');
        this.end.set((row.endAt ? utcToZonedLocal(row.endAt, this.timeZone()) : null) ?? '');
        this.allowChange.set(row.allowVoteChange);
        this.results.set(row.resultsVisibility);
        void this.store.loadTotals(row.id);
      });
    });
  }

  protected setAnswer(index: number, label: string): void {
    this.answers.update((a) => a.map((x, i) => (i === index ? { ...x, label } : x)));
  }
  protected addAnswer(): void {
    this.answers.update((a) => [...a, { key: this.nextKey++, id: null, label: '', original: '' }]);
  }
  protected removeAnswer(index: number): void {
    this.answers.update((a) => a.filter((_, i) => i !== index));
  }
  protected move(index: number, by: -1 | 1): void {
    const order = moved(this.answers().map((a) => String(a.key)), index, by);
    if (order) this.answers.update((a) => order.map((k) => a.find((x) => String(x.key) === k) as Answer));
  }

  protected async save(): Promise<void> {
    this.saved.set(false);
    const labels = this.answers().map((a) => a.label);
    const startAt = zonedLocalToUtc(this.start(), this.timeZone());
    const endAt = zonedLocalToUtc(this.end(), this.timeZone());
    const problem = validatePollInput({ question: this.question(), options: labels, startAt, endAt });
    if (problem) {
      this.problem.set(problem);
      return;
    }
    this.problem.set(null);
    const input = { question: this.question().trim(), sessionId: this.sessionId() || null, startAt, endAt, allowVoteChange: this.allowChange(), resultsVisibility: this.results() };
    const id = this.id();
    if (!id) {
      const res = await this.store.create(input, labels.map((l) => l.trim()));
      if (res.ok) await this.back();
      return; // the store shows the reason; the text stays
    }
    const row = this.existing();
    const updated = await this.store.update(id, input);
    if (!updated.ok || !row) return;
    if (this.locked()) {
      // Answers are fixed: only a corrected wording can change.
      for (const a of this.answers()) {
        if (a.id && a.label.trim() !== a.original) {
          const renamed = await this.store.renameOption(a.id, a.label.trim());
          if (!renamed.ok) return;
        }
      }
    } else {
      const before = this.store.optionsOf(id).map((o) => o.label);
      if (before.length !== labels.length || before.some((l, i) => l !== labels[i].trim())) {
        const set = await this.store.setOptions(row, labels.map((l) => l.trim()));
        if (!set.ok) return;
      }
    }
    this.loaded = false; // read the stored answers again so ids and originals match
    this.answers.set(this.store.optionsOf(id).map((o) => ({ key: this.nextKey++, id: o.id, label: o.label, original: o.label })));
    this.loaded = true;
    this.saved.set(true);
  }

  /** Picks a new state. Reopening a poll whose closing time has passed first asks for a new one. */
  protected async choose(target: PollStatus): Promise<void> {
    const row = this.existing();
    if (!row) return;
    if (target === 'published' && row.endAt && Date.parse(row.endAt) <= Date.now()) {
      this.reopenEnd.set('');
      this.reopening.set(true);
      return;
    }
    this.reopening.set(false);
    const res = target === 'published' && row.status === 'ended' ? await this.store.reopen(row, undefined) : await this.store.setStatus(row.id, target);
    if (res.ok) void this.store.loadTotals(row.id);
  }

  /** Saves the new closing time (empty clears it) and publishes the poll again. */
  protected async reopen(): Promise<void> {
    const row = this.existing();
    if (!row) return;
    const endAt = zonedLocalToUtc(this.reopenEnd(), this.timeZone());
    const res = await this.store.reopen(row, endAt);
    if (res.ok) {
      this.reopening.set(false);
      this.end.set((endAt ? utcToZonedLocal(endAt, this.timeZone()) : null) ?? '');
    }
  }

  protected async remove(): Promise<void> {
    const id = this.id();
    if (id && (await this.store.remove(id)).ok) await this.back();
  }

  protected back(): Promise<boolean> {
    return this.router.navigate(['..'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }
}
