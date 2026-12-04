import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore } from '@symposi/angular-core';
import { ContentStatusComponent } from './content-status.component';
import { EVENT_MENU } from './menu';

/** Calendar dates (no time of day) in the device language; the event's zone is named by the label. */
export function formatEventDates(startDate: string, endDate: string, timezone: string, labels: { t(key: string, params?: Record<string, unknown>): string }): string {
  const fmt = (d: string) => {
    const date = new Date(`${d}T12:00:00Z`); // noon UTC: the calendar day cannot shift
    return Number.isNaN(date.getTime()) ? d : new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' }).format(date);
  };
  const start = fmt(startDate);
  const end = fmt(endDate);
  return start === end ? labels.t('home.date_single', { start, timezone }) : labels.t('home.dates', { start, end, timezone });
}

/** The first screen of an open event: its name, intro and dates, and the way to each area. Opening it also loads the content for offline use. */
@Component({
  selector: 'sym-event-home-page',
  imports: [IonIcon, IonItem, IonLabel, IonList, RouterLink, ContentStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active.event(); as event) {
      <h1 data-testid="event-title">{{ event.name }}</h1>
      <p data-testid="home-intro">{{ labels().t('home.intro', { event: event.name }) }}</p>
      <p data-testid="home-dates">{{ dates() }}</p>
      <ion-list>
        @for (entry of areas; track entry.id) {
          <ion-item [routerLink]="[entry.path]" queryParamsHandling="preserve" [detail]="true" [attr.data-testid]="'home-link-' + entry.id">
            @if (entry.icon) { <ion-icon slot="start" [name]="entry.icon" aria-hidden="true" /> }
            <ion-label>{{ labels().t(entry.labelKey) }}</ion-label>
          </ion-item>
        }
      </ion-list>
      <sym-content-status />
    }
  `,
})
export class EventHomePage {
  protected readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  /** Everything but the home itself and the actions. */
  protected readonly areas = EVENT_MENU.filter((e) => e.path && !e.action);
  protected readonly dates = computed(() => {
    const e = this.active.event();
    return e ? formatEventDates(e.startDate, e.endDate, e.timezone, this.labels()) : '';
  });

  constructor() {
    inject(EventContentStore); // starts following the open event, so the content is stored for offline use
  }
}
