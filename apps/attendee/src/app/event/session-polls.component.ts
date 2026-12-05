import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActiveEventStore, DEFAULT_LABELS, PollStore } from '@symposi/angular-core';
import { POLL_STATE_LABEL } from './poll-status.component';

/** The polls linked to a session, on the session screen. Draws nothing when there are none. Not-yet-open polls are named but not linked. */
@Component({
  selector: 'sym-session-polls',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (polls().length > 0) {
      <section data-testid="session-polls">
        <h2>{{ labels().t('polls.session_heading') }}</h2>
        <ul>
          @for (v of polls(); track v.poll.id) {
            <li data-testid="session-poll">
              @if (v.state === 'not_open') {
                <span data-testid="poll-question">{{ v.poll.question }}</span>
              } @else {
                <a [routerLink]="['../../polls', v.poll.id]" queryParamsHandling="preserve" data-testid="poll-question">{{ v.poll.question }}</a>
              }
              <small data-testid="poll-state">{{ labels().t(stateLabel(v.state)) }}</small>
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class SessionPollsComponent {
  readonly sessionId = input.required<string>();
  private readonly store = inject(PollStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  protected readonly polls = computed(() => this.store.forSession(this.sessionId()));
  protected stateLabel(state: keyof typeof POLL_STATE_LABEL) { return POLL_STATE_LABEL[state]; }
}
