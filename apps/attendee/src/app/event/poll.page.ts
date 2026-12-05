import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveEventStore, DEFAULT_LABELS, PollStore } from '@symposi/angular-core';
import { formatInZone, pollOpensAt, type LabelKey, type PollResultsPolicy } from '@symposi/domain';
import { POLL_STATE_LABEL, PollGateComponent, PollStatusComponent } from './poll-status.component';

const HIDDEN: Record<Exclude<PollResultsPolicy, 'show'>, LabelKey> = {
  hidden_always: 'polls.results.hidden_always',
  hidden_until_closed: 'polls.results.hidden_until_closed',
  hidden_until_voted: 'polls.results.hidden_until_voted',
};

/**
 * One poll: pick one answer and send it (online only, never queued), change it when the poll allows, and see the
 * totals when the poll's rule allows. Questions and answers are plain text.
 */
@Component({
  selector: 'sym-poll-page',
  imports: [RouterLink, PollGateComponent, PollStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `fieldset { border: 0; padding: 0; margin: 0 0 12px; } label { display: block; margin: 6px 0; } .bar { display: block; height: 6px; background: currentColor; opacity: .35; }`,
  template: `
    <sym-poll-status />
    <sym-poll-gate>
      @if (view(); as v) {
        <article data-testid="poll">
          <h1 data-testid="poll-question">{{ v.poll.question }}</h1>
          <p data-testid="poll-state">{{ labels().t(stateLabel()) }}</p>
          @if (v.state === 'not_open') {
            @if (opens(); as when) { <p data-testid="poll-opens">{{ labels().t('polls.opens_at', { time: when }) }}</p> }
          } @else if (v.acceptsVote) {
            <form data-testid="vote-form" (submit)="send($event)">
              <fieldset [disabled]="store.needsConnection() || busy()">
                <legend>{{ labels().t('polls.choose') }}</legend>
                @for (o of v.options; track o.id) {
                  <label>
                    <input type="radio" name="answer" [value]="o.id" [checked]="selected() === o.id" (change)="choice.set(o.id)" data-testid="answer" />
                    {{ o.label }}
                  </label>
                }
              </fieldset>
              <button type="submit" data-testid="vote" [disabled]="!canSend()">{{ labels().t(v.votedOptionId ? 'polls.change_vote' : 'polls.vote') }}</button>
            </form>
            @if (store.needsConnection()) { <p data-testid="needs-connection" role="status">{{ labels().t('polls.needs_connection') }}</p> }
          } @else if (yours(); as label) {
            <p data-testid="your-answer">{{ labels().t('polls.your_answer') }}: <strong>{{ label }}</strong></p>
          }
          @if (error(); as key) { <p data-testid="vote-error" role="alert">{{ labels().t(key) }}</p> }

          @if (v.state !== 'not_open') {
            <section data-testid="results" [attr.aria-label]="labels().t('polls.results.title')">
              <h2>{{ labels().t('polls.results.title') }}</h2>
              @if (hidden(); as key) {
                <p data-testid="results-hidden">{{ labels().t(key) }}</p>
              } @else if (totals(); as rows) {
                <ul>
                  @for (r of rows; track r.id) {
                    <li data-testid="result">
                      <span data-testid="result-label">{{ r.label }}</span>{{ ' ' }}<span data-testid="result-count">{{ labels().t('polls.results.votes', { count: r.votes }) }} ({{ r.percent }}%)</span>
                      <span class="bar" aria-hidden="true" [style.width.%]="r.percent"></span>
                    </li>
                  }
                </ul>
                <p data-testid="results-total">{{ labels().t('polls.results.total', { count: sum() }) }}</p>
              } @else if (store.needsConnection()) {
                <p data-testid="results-offline" role="status">{{ labels().t('polls.needs_connection') }}</p>
              } @else if (resultsError(); as key) {
                <p data-testid="results-error" role="alert">{{ labels().t(key) }}</p>
              }
            </section>
          }
        </article>
      } @else {
        <p data-testid="poll-not-found">{{ labels().t('polls.error.not_found') }}</p>
      }
      <a [routerLink]="['..']" queryParamsHandling="preserve" data-testid="polls-back">{{ labels().t('polls.back') }}</a>
    </sym-poll-gate>
  `,
})
export class PollPage {
  protected readonly store = inject(PollStore);
  private readonly active = inject(ActiveEventStore);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  protected readonly choice = signal<string | null>(null);

  protected readonly pollId = computed(() => this.params().get('pollId') ?? '');
  protected readonly view = computed(() => this.store.view(this.pollId()));
  protected readonly busy = computed(() => !!this.store.busy()[this.pollId()]);
  protected readonly stateLabel = computed(() => POLL_STATE_LABEL[this.view()?.state ?? 'unavailable']);
  /** The answer picked, or the person's own until they pick another. */
  protected readonly selected = computed(() => this.choice() ?? this.view()?.votedOptionId ?? null);
  protected readonly canSend = computed(() => {
    const v = this.view();
    const pick = this.selected();
    return !!v && v.acceptsVote && !!pick && pick !== v.votedOptionId && !this.busy() && !this.store.needsConnection();
  });
  protected readonly yours = computed(() => {
    const v = this.view();
    return v?.options.find((o) => o.id === v.votedOptionId)?.label ?? null;
  });
  protected readonly error = computed(() => this.store.error(this.pollId()));
  protected readonly resultsError = computed(() => this.store.resultsError(this.pollId()));
  protected readonly hidden = computed(() => {
    const policy = this.view()?.resultsPolicy;
    return policy && policy !== 'show' ? HIDDEN[policy] : null;
  });
  private readonly rawTotals = computed(() => this.store.totals(this.pollId()));
  protected readonly sum = computed(() => (this.rawTotals() ?? []).reduce((n, t) => n + t.votes, 0));
  /** Count and share per answer, in the organiser's order. */
  protected readonly totals = computed(() => {
    const v = this.view();
    const raw = this.rawTotals();
    if (!v || !raw || this.hidden()) return null;
    const total = this.sum();
    return v.options.map((o) => {
      const votes = raw.find((t) => t.optionId === o.id)?.votes ?? 0;
      return { id: o.id, label: o.label, votes, percent: total === 0 ? 0 : Math.round((votes / total) * 100) };
    });
  });

  /** Changes only when the totals should be asked for again: the poll may show them now, and the person's vote or the poll's state moved. */
  private readonly resultsKey = computed(() => {
    const v = this.view();
    return v && v.resultsPolicy === 'show' ? `${v.poll.id}|${v.votedOptionId ?? ''}|${v.state}` : null;
  });

  constructor() {
    // Ask for the totals only when the poll's rule and the person's own vote say they may be shown. The store sends no request otherwise.
    effect(() => {
      if (this.resultsKey() === null) return;
      const id = untracked(() => this.pollId());
      untracked(() => void this.store.loadResults(id));
    });
  }

  protected opens(): string | null {
    const v = this.view();
    const at = v ? pollOpensAt(v.poll) : null;
    return at === null ? null : formatInZone(new Date(at).toISOString(), this.active.event()?.timezone ?? 'UTC', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    const pick = this.selected();
    if (!this.canSend() || !pick) return;
    const res = await this.store.vote(this.pollId(), pick);
    if (res.ok) this.choice.set(null);
  }
}
