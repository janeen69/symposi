import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { IonButton, IonInput, IonItem, IonList, IonText } from '@ionic/angular';
import type { Labels } from './labels';

/**
 * Organiser MFA enrolment: shows the secret as text and the QR code image that Supabase Auth
 * returns with the enrolment (an SVG image, so no QR library and no external service), then takes
 * the first code to confirm the factor. Presentation only.
 */
@Component({
  selector: 'sym-mfa-enrol',
  imports: [IonButton, IonInput, IonItem, IonList, IonText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 data-testid="mfa-title">{{ labels().t('shell.mfa.enrol_title') }}</h1>
    <p>{{ labels().t('auth.mfa.enrol_required') }}</p>
    <p>{{ labels().t('shell.mfa.enrol_intro') }}</p>
    @if (qrCode(); as qr) {
      <img data-testid="qr" class="qr" [src]="qr" [alt]="labels().t('shell.mfa.qr_label')" width="200" height="200" />
    }
    @if (secret(); as s) {
      <p>{{ labels().t('shell.mfa.secret_label') }}: <code data-testid="secret">{{ s }}</code></p>
    }
    <form (submit)="submit($event)">
      <ion-list>
        <ion-item>
          <ion-input data-testid="mfa-code" inputmode="numeric" autocomplete="one-time-code" [label]="labels().t('shell.mfa.code_label')" labelPlacement="stacked" (ionInput)="code.set($any($event).detail.value ?? '')" />
        </ion-item>
      </ion-list>
      <ion-button data-testid="mfa-confirm" type="submit" expand="block" [disabled]="busy()">{{ labels().t('shell.mfa.confirm') }}</ion-button>
    </form>
    @if (errorKey(); as key) {
      <ion-text color="danger"><p data-testid="error" role="alert">{{ labels().t(key) }}</p></ion-text>
    }
  `,
  styles: `.qr { display: block; margin: 0 auto 1rem; background: #fff; }`,
})
export class MfaEnrolComponent {
  readonly labels = input.required<Labels>();
  readonly secret = input<string | null>(null);
  /** The image the enrolment returned (an SVG data URL), or null while it loads. */
  readonly qrCode = input<string | null>(null);
  readonly errorKey = input<string | null>(null);
  readonly busy = input(false);
  readonly confirmed = output<string>();
  protected readonly code = signal('');

  protected submit(event: Event): void {
    event.preventDefault();
    this.confirmed.emit(this.code().trim());
  }
}

/** The sign-in challenge for an organiser who already has a verified factor. */
@Component({
  selector: 'sym-mfa-challenge',
  imports: [IonButton, IonInput, IonItem, IonList, IonText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 data-testid="mfa-title">{{ labels().t('shell.mfa.challenge_title') }}</h1>
    <p>{{ labels().t('auth.mfa.challenge_required') }}</p>
    <form (submit)="submit($event)">
      <ion-list>
        <ion-item>
          <ion-input data-testid="mfa-code" inputmode="numeric" autocomplete="one-time-code" [label]="labels().t('shell.mfa.code_label')" labelPlacement="stacked" (ionInput)="code.set($any($event).detail.value ?? '')" />
        </ion-item>
      </ion-list>
      <ion-button data-testid="mfa-confirm" type="submit" expand="block" [disabled]="busy()">{{ labels().t('shell.mfa.confirm') }}</ion-button>
    </form>
    @if (errorKey(); as key) {
      <ion-text color="danger"><p data-testid="error" role="alert">{{ labels().t(key) }}</p></ion-text>
    }
  `,
})
export class MfaChallengeComponent {
  readonly labels = input.required<Labels>();
  readonly errorKey = input<string | null>(null);
  readonly busy = input(false);
  readonly submitted = output<string>();
  protected readonly code = signal('');

  protected submit(event: Event): void {
    event.preventDefault();
    this.submitted.emit(this.code().trim());
  }
}
