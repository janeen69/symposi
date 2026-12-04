import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore } from '@symposi/angular-core';
import { RefreshButtonComponent, RefreshIndicatorComponent } from '@symposi/ui';

/** Says what the stored content is doing (loading bar, last updated, offline, failed) and offers the refresh button. */
@Component({
  selector: 'sym-content-status',
  imports: [RefreshButtonComponent, RefreshIndicatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-refresh-indicator [labels]="labels()" [refreshing]="store.refreshing()" [lastRefreshedAt]="store.lastRefreshedAt()" [failed]="store.failed()" [offline]="store.stale()" />
    <sym-refresh-button [labels]="labels()" [refreshing]="store.refreshing()" [nextRefreshAllowedAt]="store.nextRefreshAllowedAt()" (refresh)="store.refresh()" />
  `,
})
export class ContentStatusComponent {
  protected readonly store = inject(EventContentStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = () => this.active.labels() ?? DEFAULT_LABELS;
}
