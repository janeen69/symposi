import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IonButton } from '@ionic/angular';
import type { Labels } from './labels';

/** Shown for an unknown event and for one the person cannot read: the two look identical, on purpose. */
@Component({
  selector: 'sym-not-found',
  imports: [IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 data-testid="not-found-title">{{ labels().t('shell.not_found.title') }}</h1>
    <p>{{ labels().t('shell.not_found.body') }}</p>
    <ion-button data-testid="not-found-back" (click)="back.emit()">{{ labels().t('shell.not_found.back') }}</ion-button>
  `,
})
export class NotFoundComponent {
  readonly labels = input.required<Labels>();
  readonly back = output<void>();
}
