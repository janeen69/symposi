import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IonButton, IonItem, IonLabel, IonList } from '@ionic/angular';
import type { Labels } from './labels';

export type EventListItem = { id: string; slug: string; name: string; startDate: string; endDate: string; organisationId: string };

/**
 * A list of events to open: a person's events, or the choice between events that share a slug.
 * Shows the empty state and the offline message by label. Presentation only.
 */
@Component({
  selector: 'sym-event-list',
  imports: [IonButton, IonItem, IonLabel, IonList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 data-testid="events-title">{{ labels().t(titleKey()) }}</h1>
    @if (introKey(); as intro) {
      <p>{{ labels().t(intro) }}</p>
    }
    @if (offline()) {
      <p data-testid="offline" role="status">{{ labels().t('shell.offline.title') }}</p>
    } @else if (loading()) {
      <p role="status">{{ labels().t('shell.loading') }}</p>
    } @else if (events().length === 0) {
      <p data-testid="empty">{{ labels().t('shell.events.empty_state') }}</p>
    } @else {
      <ion-list>
        @for (event of events(); track event.id) {
          <ion-item>
            <ion-label>
              <h2 data-testid="event-name">{{ event.name }}</h2>
              <p>{{ event.startDate }} – {{ event.endDate }}</p>
            </ion-label>
            <ion-button slot="end" data-testid="open-event" fill="outline" (click)="opened.emit(event)">{{ labels().t('shell.events.open') }}</ion-button>
          </ion-item>
        }
      </ion-list>
    }
  `,
})
export class EventListComponent {
  readonly labels = input.required<Labels>();
  readonly events = input<EventListItem[]>([]);
  readonly titleKey = input('shell.events.title');
  readonly introKey = input<string | null>(null);
  readonly loading = input(false);
  readonly offline = input(false);
  readonly opened = output<EventListItem>();
}
