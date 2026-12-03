import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { AUTH_CLIENT, CONTENT_REPOSITORY } from '@symposi/angular-core';
import { createEventLabelResolver } from '@symposi/labels';
import { environment } from '../../environments/environment';

/**
 * DEV-ONLY run-up screen (routed only when isDevMode()). Proves organiser sign-in, TOTP
 * enrolment (AAL2) and RLS-filtered content in a real browser. Not a product screen; real
 * organiser screens arrive as OpenSpec changes.
 */
@Component({
  selector: 'sym-manage-smoke-page',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar><ion-title>Dev smoke (manage)</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <p data-testid="status">{{ status() }}</p>
      <p data-testid="aal">{{ aal() }}</p>
      @if (!signedIn()) {
        <input #email data-testid="email" type="email" placeholder="email" />
        <button data-testid="send-code" (click)="sendCode(email.value)">Send code</button>
        <input #code data-testid="code" inputmode="numeric" placeholder="code" />
        <button data-testid="verify" (click)="verify(email.value, code.value)">Verify</button>
      } @else {
        <button data-testid="enrol" (click)="enrol()">Enrol TOTP</button>
        @if (secret(); as s) { <p>Secret: <code data-testid="secret">{{ s }}</code></p> }
        <input #totp data-testid="totp" inputmode="numeric" placeholder="totp code" />
        <button data-testid="verify-totp" (click)="verifyTotp(totp.value)">Verify TOTP</button>
        <button data-testid="counts" (click)="counts()">Load content</button>
        <button data-testid="sign-out" (click)="signOut()">Sign out</button>
      }
      @if (summary(); as s) { <p data-testid="summary">{{ s }}</p> }
      @if (error(); as e) { <p data-testid="error">{{ e }}</p> }
    </ion-content>
  `,
})
export class ManageSmokePage {
  private readonly auth = inject(AUTH_CLIENT);
  private readonly content = inject(CONTENT_REPOSITORY);
  private readonly labels = createEventLabelResolver(environment.demoEventId);
  private factorId: string | null = null;

  protected readonly status = signal('signed out');
  protected readonly aal = signal('');
  protected readonly signedIn = signal(false);
  protected readonly secret = signal<string | null>(null);
  protected readonly summary = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.auth.getSession().then((s) => this.setSession(!!s));
  }

  private async setSession(signedIn: boolean) {
    this.signedIn.set(signedIn);
    this.status.set(signedIn ? 'signed in' : 'signed out');
    if (!signedIn) return this.aal.set('');
    const a = await this.auth.getAssuranceLevel();
    this.aal.set(a.ok ? `${a.value.current}/${a.value.next}` : '');
  }

  private fail(labelKey: Parameters<typeof this.labels.t>[0]) {
    this.error.set(this.labels.t(labelKey));
  }

  protected async sendCode(email: string) {
    const r = await this.auth.requestEmailCode(email);
    if (r.ok) { this.error.set(null); this.status.set('code sent'); } else this.fail(r.labelKey);
  }

  protected async verify(email: string, code: string) {
    const r = await this.auth.verifyEmailCode(email, code);
    if (r.ok) { this.error.set(null); await this.setSession(true); } else this.fail(r.labelKey);
  }

  protected async enrol() {
    const r = await this.auth.enrolTotp('dev');
    if (!r.ok) return this.fail(r.labelKey);
    this.factorId = r.value.factorId;
    this.secret.set(r.value.secret); // shown as text; the QR image is not rendered here
  }

  protected async verifyTotp(code: string) {
    if (!this.factorId) {
      const f = await this.auth.listVerifiedFactors();
      this.factorId = f.ok ? (f.value[0]?.id ?? null) : null;
    }
    if (!this.factorId) return this.fail('auth.error.generic');
    const r = await this.auth.verifyTotp(this.factorId, code);
    if (r.ok) { this.error.set(null); await this.setSession(true); } else this.fail(r.labelKey);
  }

  protected async counts() {
    const r = await this.content.listContent(environment.demoEventId);
    if (!r.ok) return this.fail(r.labelKey);
    const c = r.value;
    this.summary.set(`faq groups ${c.faqGroups.length}, entries ${c.faqEntries.length}, venues ${c.venues.length}, pages ${c.infoPages.length}`);
  }

  protected async signOut() {
    await this.auth.signOut();
    this.summary.set(null);
    this.secret.set(null);
    await this.setSession(false);
  }
}
