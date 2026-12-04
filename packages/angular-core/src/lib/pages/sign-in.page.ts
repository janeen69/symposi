import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { SignInComponent } from '@symposi/ui';
import { rememberReturnTo, safeReturnPath, takeReturnTo } from '../return-path';
import { SessionStore } from '../session-store';
import { DEFAULT_LABELS } from '../shell-options';

/** The sign-in screen: an emailed code or Google, then on to where the person was heading. */
@Component({
  selector: 'sym-sign-in-page',
  imports: [IonContent, SignInComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <sym-sign-in
        [labels]="labels"
        [step]="step()"
        [errorKey]="errorKey()"
        [busy]="busy()"
        [initialEmail]="email()"
        (codeRequested)="requestCode($event)"
        (codeSubmitted)="verify($event)"
        (google)="google()"
        (changeEmail)="step.set('email')"
      />
    </ion-content>
  `,
})
export class SignInPage {
  private readonly store = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly step = signal<'email' | 'code'>('email');
  protected readonly email = signal('');
  protected readonly errorKey = signal<string | null>(null);
  protected readonly busy = signal(false);

  constructor() {
    void this.store.start();
    // Signed in by a code, by Google coming back, or in another tab: go where the person was heading.
    effect(() => {
      if (this.store.status() === 'signedIn') untracked(() => void this.router.navigateByUrl(this.target()));
    });
  }

  /**
   * Ionic keeps a page it left and shows the same instance when the person comes back (after a
   * sign-out, say), so start from a clean form each time rather than on the old code step.
   */
  ionViewWillEnter(): void {
    this.step.set('email');
    this.email.set('');
    this.errorKey.set(null);
    this.busy.set(false);
  }

  private target(): string {
    const fromQuery = safeReturnPath(this.route.snapshot.queryParamMap.get('returnTo'));
    const remembered = takeReturnTo();
    return fromQuery !== '/' ? fromQuery : (remembered ?? '/');
  }

  protected async requestCode(email: string): Promise<void> {
    this.email.set(email);
    if (!email.includes('@')) return void this.errorKey.set('auth.error.email_invalid');
    this.busy.set(true);
    const result = await this.store.requestCode(email);
    this.busy.set(false);
    this.errorKey.set(result.ok ? null : result.labelKey);
    if (result.ok) this.step.set('code');
  }

  protected async verify(code: string): Promise<void> {
    this.busy.set(true);
    const result = await this.store.verifyCode(this.email(), code);
    this.busy.set(false);
    this.errorKey.set(result.ok ? null : result.labelKey);
  }

  protected async google(): Promise<void> {
    rememberReturnTo(safeReturnPath(this.route.snapshot.queryParamMap.get('returnTo')));
    this.busy.set(true);
    const result = await this.store.signInWithGoogle(`${window.location.origin}/`);
    this.busy.set(false);
    this.errorKey.set(result.ok ? null : result.labelKey);
  }
}
