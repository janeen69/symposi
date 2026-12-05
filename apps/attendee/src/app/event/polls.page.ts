import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActiveEventStore, DEFAULT_LABELS, PollStore } from '@symposi/angular-core';
import { formatInZone, pollOpensAt } from '@symposi/domain';
import type { PollView } from '@symposi/angular-core';
import { POLL_STATE_LABEL, PollGateComponent, PollStatusComponent } from './poll-status.component';

/** The event's published and ended polls with the state of each. A poll that has not started shows when it opens and cannot be opened. Plain text only. */
@Component({
  selector: 'sym-polls-page',
  imports: [RouterLink, PollGateComponent, PollStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `ul { list-style: none; padding: 0; } li { margin-bottom: 12px; }`,
  template: `
    <h1>{{ labels().t('polls.title') }}</h1>
    <sym-poll-status />
    <sym-poll-gate>
      @if (store.views().length === 0) {
        <p data-testid="polls-empty">{{ labels().t('polls.none') }}</p>
      } @else {
        <ul>
          @for (v of store.views(); track v.poll.id) {
            <li data-testid="poll">
              @if (v.state === 'not_open') {
                <span data-testid="poll-question">{{ v.poll.question }}</span>
              } @else {
                <a [routerLink]="[v.poll.id]" queryParamsHandling="preserve" data-testid="poll-question">{{ v.poll.question }}</a>
              }
              <small data-testid="poll-state">{{ labels().t(stateLabel(v)) }}</small>
              @if (v.state === 'not_open' && opens(v); as when) { <small data-testid="poll-opens">{{ labels().t('polls.opens_at', { time: when }) }}</small> }
              @if (v.votedOptionId && v.state !== 'open_voted') { <small data-testid="poll-voted">{{ labels().t('polls.voted') }}</small> }
            </li>
          }
        </ul>
      }
    </sym-poll-gate>
  `,
})
export class PollsPage {
  protected readonly store = inject(PollStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  private readonly zone = computed(() => this.active.event()?.timezone ?? 'UTC');

  protected stateLabel(v: PollView) { return POLL_STATE_LABEL[v.state]; }

  /** When a poll that has not started opens, in the event's zone. */
  protected opens(v: PollView): string | null {
    const at = pollOpensAt(v.poll);
    return at === null ? null : formatInZone(new Date(at).toISOString(), this.zone(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
}
