import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { IonButton, IonInput, IonItem, IonList, IonText } from '@ionic/angular';
import type { Labels } from './labels';

/**
 * Sign-in by emailed code, or Google. No password, no magic link. Presentation only: it emits what
 * the person did and the app does the work. Before sign-in no event is readable, so the app passes
 * default labels and the neutral theme applies.
 */
@Component({
  selector: 'sym-sign-in',
  imports: [IonButton, IonInput, IonItem, IonList, IonText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 data-testid="sign-in-title">{{ labels().t('shell.signin.title') }}</h1>
    @if (step() === 'email') {
      <p>{{ labels().t('shell.signin.intro') }}</p>
      <form (submit)="submitEmail($event)">
        <ion-list>
          <ion-item>
            <ion-input
              data-testid="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              [label]="labels().t('shell.signin.email_label')"
              labelPlacement="stacked"
              [value]="email()"
              (ionInput)="email.set($any($event).detail.value ?? '')"
            />
          </ion-item>
        </ion-list>
        <ion-button data-testid="send-code" type="submit" expand="block" [disabled]="busy()">{{ labels().t('shell.signin.send_code') }}</ion-button>
      </form>
      <ion-button data-testid="google" fill="outline" expand="block" [disabled]="busy()" (click)="google.emit()">{{ labels().t('shell.signin.google') }}</ion-button>
    } @else {
      <p>{{ labels().t('shell.signin.code_hint') }}</p>
      <form (submit)="submitCode($event)">
        <ion-list>
          <ion-item>
            <ion-input
              data-testid="code"
              inputmode="numeric"
              autocomplete="one-time-code"
              [label]="labels().t('shell.signin.code_label')"
              labelPlacement="stacked"
              (ionInput)="code.set($any($event).detail.value ?? '')"
            />
          </ion-item>
        </ion-list>
        <ion-button data-testid="verify" type="submit" expand="block" [disabled]="busy()">{{ labels().t('shell.signin.verify') }}</ion-button>
      </form>
      <ion-button data-testid="use-other-email" fill="clear" expand="block" (click)="changeEmail.emit()">{{ labels().t('shell.signin.use_other_email') }}</ion-button>
    }
    @if (errorKey(); as key) {
      <ion-text color="danger"><p data-testid="error" role="alert">{{ labels().t(key) }}</p></ion-text>
    }
  `,
})
export class SignInComponent {
  readonly labels = input.required<Labels>();
  readonly step = input<'email' | 'code'>('email');
  /** A label key to show as the error, or null. */
  readonly errorKey = input<string | null>(null);
  readonly busy = input(false);
  /** Pre-filled address, for returning to the form. */
  readonly initialEmail = input('');

  readonly codeRequested = output<string>();
  readonly codeSubmitted = output<string>();
  readonly google = output<void>();
  readonly changeEmail = output<void>();

  protected readonly email = signal('');
  protected readonly code = signal('');

  protected submitEmail(event: Event): void {
    event.preventDefault();
    this.codeRequested.emit((this.email() || this.initialEmail()).trim());
  }

  protected submitCode(event: Event): void {
    event.preventDefault();
    this.codeSubmitted.emit(this.code().trim());
  }
}
