import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { MfaChallengeComponent, MfaEnrolComponent } from '@symposi/ui';
import { safeReturnPath } from '../return-path';
import { SessionStore } from '../session-store';
import { DEFAULT_LABELS } from './shell-options';

/** First-time organiser MFA: show the secret and QR code, then confirm one code. */
@Component({
  selector: 'sym-mfa-enrol-page',
  imports: [IonContent, MfaEnrolComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <sym-mfa-enrol [labels]="labels" [secret]="secret()" [qrCode]="qrCode()" [errorKey]="errorKey()" [busy]="busy()" (confirmed)="confirm($event)" />
    </ion-content>
  `,
})
export class MfaEnrolPage implements OnInit {
  private readonly store = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly secret = signal<string | null>(null);
  protected readonly qrCode = signal<string | null>(null);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly busy = signal(false);
  private factorId: string | null = null;

  async ngOnInit(): Promise<void> {
    const enrolment = await this.store.enrolTotp();
    if (!enrolment.ok) return void this.errorKey.set(enrolment.labelKey);
    this.factorId = enrolment.value.factorId;
    this.secret.set(enrolment.value.secret);
    this.qrCode.set(enrolment.value.qrCode);
  }

  protected async confirm(code: string): Promise<void> {
    if (!this.factorId) return;
    this.busy.set(true);
    const result = await this.store.verifyTotp(this.factorId, code);
    this.busy.set(false);
    this.errorKey.set(result.ok ? null : result.labelKey);
    if (result.ok) await this.router.navigateByUrl(safeReturnPath(this.route.snapshot.queryParamMap.get('returnTo')));
  }
}

/** The organiser's sign-in challenge: one code from their authenticator app. */
@Component({
  selector: 'sym-mfa-challenge-page',
  imports: [IonContent, MfaChallengeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <sym-mfa-challenge [labels]="labels" [errorKey]="errorKey()" [busy]="busy()" (submitted)="submit($event)" />
    </ion-content>
  `,
})
export class MfaChallengePage {
  private readonly store = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly errorKey = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected async submit(code: string): Promise<void> {
    this.busy.set(true);
    const result = await this.store.verifyChallenge(code);
    this.busy.set(false);
    this.errorKey.set(result.ok ? null : result.labelKey);
    if (result.ok) await this.router.navigateByUrl(safeReturnPath(this.route.snapshot.queryParamMap.get('returnTo')));
  }
}
