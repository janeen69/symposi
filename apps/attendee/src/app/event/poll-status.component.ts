import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, PollStore } from '@symposi/angular-core';
import type { LabelKey, PollState } from '@symposi/domain';
import { RefreshButtonComponent, RefreshIndicatorComponent } from '@symposi/ui';

/** The label that names a poll's state on the list and the poll screen. */
export const POLL_STATE_LABEL: Record<PollState, LabelKey> = {
  not_open: 'polls.not_open',
  open: 'polls.open',
  open_voted: 'polls.voted',
  closed: 'polls.closed',
  closed_voted: 'polls.closed',
  unavailable: 'polls.not_open',
};

/** Says what the stored polls are doing (loading bar, last updated, offline, failed) and offers the refresh button. */
@Component({
  selector: 'sym-poll-status',
  imports: [RefreshButtonComponent, RefreshIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-refresh-indicator [labels]="labels()" [refreshing]="store.refreshing()" [lastRefreshedAt]="store.lastRefreshedAt()" [failed]="store.failed()" [offline]="store.needsConnection()" />
    <sym-refresh-button [labels]="labels()" [refreshing]="store.refreshing()" [nextRefreshAllowedAt]="store.nextRefreshAllowedAt()" (refresh)="store.refresh()" />
  `,
})
export class PollStatusComponent {
  protected readonly store = inject(PollStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}

/** Shows the screen's content once the event's polls are known, otherwise why there are none yet. */
@Component({
  selector: 'sym-poll-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (store.state()) {
      @case ('ready') { <ng-content /> }
      @case ('loading') { <p data-testid="content-loading" role="status">{{ labels().t('shell.loading') }}</p> }
      @case ('offline') { <p data-testid="content-offline" role="status">{{ labels().t('shell.offline.title') }}</p> }
      @case ('error') { <p data-testid="content-error" role="alert">{{ labels().t('polls.error.load') }}</p> }
    }
  `,
})
export class PollGateComponent {
  protected readonly store = inject(PollStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}
