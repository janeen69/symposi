import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonItem, IonLabel, IonList } from '@ionic/angular';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore } from '@symposi/angular-core';
import { ContentGateComponent } from './content-gate.component';
import { ContentStatusComponent } from './content-status.component';

/** The event's published information pages, by title, in the organiser's order. */
@Component({
  selector: 'sym-info-pages-page',
  imports: [IonItem, IonLabel, IonList, RouterLink, ContentGateComponent, ContentStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ labels().t('pages.title') }}</h1>
    <sym-content-status />
    <sym-content-gate>
      @if (store.pages().length === 0) {
        <p data-testid="pages-empty">{{ labels().t('pages.empty_state') }}</p>
      } @else {
        <ion-list data-testid="pages-list">
          @for (page of store.pages(); track page.id) {
            <ion-item [routerLink]="[page.slug]" queryParamsHandling="preserve" [detail]="true"><ion-label>{{ page.title }}</ion-label></ion-item>
          }
        </ion-list>
      }
    </sym-content-gate>
  `,
})
export class InfoPagesPage {
  protected readonly store = inject(EventContentStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}
