import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { DEFAULT_LABELS, SessionStore } from '@symposi/angular-core';

/** A signed-in person who organises no event: no organiser screen, no event data. */
@Component({
  selector: 'sym-no-access-page',
  imports: [IonContent, IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <h1>{{ labels.t('shell.manage.title') }}</h1>
      <p data-testid="no-access">{{ labels.t('shell.manage.no_access') }}</p>
      <ion-button data-testid="sign-out" (click)="signOut()">{{ labels.t('shell.signout') }}</ion-button>
    </ion-content>
  `,
})
export class NoAccessPage {
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  protected readonly labels = DEFAULT_LABELS;

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/sign-in');
  }
}
