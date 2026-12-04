import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, ScheduleStore } from '@symposi/angular-core';
import { RefreshButtonComponent, RefreshIndicatorComponent } from '@symposi/ui';

/** Says what the stored schedule is doing (loading bar, last updated, offline, failed) and offers the refresh button. */
@Component({
  selector: 'sym-schedule-status',
  imports: [RefreshButtonComponent, RefreshIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-refresh-indicator [labels]="labels()" [refreshing]="store.refreshing()" [lastRefreshedAt]="store.lastRefreshedAt()" [failed]="store.failed()" [offline]="store.stale()" />
    <sym-refresh-button [labels]="labels()" [refreshing]="store.refreshing()" [nextRefreshAllowedAt]="store.nextRefreshAllowedAt()" (refresh)="store.refresh()" />
  `,
})
export class ScheduleStatusComponent {
  protected readonly store = inject(ScheduleStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}

/** Shows the screen's content once the event's schedule is known, otherwise why there is none yet. */
@Component({
  selector: 'sym-schedule-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (store.state()) {
      @case ('ready') { <ng-content /> }
      @case ('loading') { <p data-testid="content-loading" role="status">{{ labels().t('shell.loading') }}</p> }
      @case ('offline') { <p data-testid="content-offline" role="status">{{ labels().t('shell.offline.title') }}</p> }
      @case ('error') { <p data-testid="content-error" role="alert">{{ labels().t('shell.error.generic') }}</p> }
    }
  `,
})
export class ScheduleGateComponent {
  protected readonly store = inject(ScheduleStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}
