import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IonButton, IonButtons, IonHeader, IonToolbar } from '@ionic/angular';
import type { Labels } from './labels';

/** A bare header with a sign-out button, for screens outside an event shell (event list, MFA). */
@Component({
  selector: 'sym-sign-out-bar',
  imports: [IonButton, IonButtons, IonHeader, IonToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="end">
          <ion-button data-testid="sign-out" (click)="signOut.emit()">{{ labels().t('shell.signout') }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
  `,
})
export class SignOutBarComponent {
  readonly labels = input.required<Labels>();
  readonly signOut = output<void>();
}
