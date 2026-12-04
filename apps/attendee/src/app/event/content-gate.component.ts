import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore } from '@symposi/angular-core';

/** Shows the screen's content once the event's content is known, otherwise why there is none yet. */
@Component({
  selector: 'sym-content-gate',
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
export class ContentGateComponent {
  protected readonly store = inject(EventContentStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = () => this.active.labels() ?? DEFAULT_LABELS;
}
