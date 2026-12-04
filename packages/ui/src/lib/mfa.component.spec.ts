import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { MfaChallengeComponent, MfaEnrolComponent } from './mfa.component';
import { keyLabels, literalText, submit, typeInto } from './testing';

function create<T>(component: new () => T, inputs: Record<string, unknown> = {}) {
  TestBed.resetTestingModule(); // a test may create more than one component
  TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
  const fixture = TestBed.createComponent(component);
  fixture.componentRef.setInput('labels', keyLabels);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, instance: fixture.componentInstance };
}

describe('MfaEnrolComponent', () => {
  it('shows the QR image and the secret as text, with label-driven wording', () => {
    const { host, fixture } = create(MfaEnrolComponent, { secret: 'ABCD EFGH', qrCode: 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E' });
    expect(host.querySelector('[data-testid="secret"]')?.textContent).toBe('ABCD EFGH');
    const img = host.querySelector('[data-testid="qr"]') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.getAttribute('alt')).toBe('[shell.mfa.qr_label]');
    expect(literalText(fixture).replace('ABCDEFGH', '')).toBe('');
    expect(host.textContent).toContain('[auth.mfa.enrol_required]');
  });

  it('shows neither image nor secret while the enrolment is loading', () => {
    const { host } = create(MfaEnrolComponent);
    expect(host.querySelector('[data-testid="qr"]')).toBeNull();
    expect(host.querySelector('[data-testid="secret"]')).toBeNull();
  });

  it('emits the typed code, and shows an error by label key', () => {
    const { host, instance, fixture } = create(MfaEnrolComponent, { secret: 's' });
    const codes: string[] = [];
    instance.confirmed.subscribe((c) => codes.push(c));
    typeInto(host, '[data-testid="mfa-code"]', ' 123456 ');
    submit(host);
    expect(codes).toEqual(['123456']);
    fixture.componentRef.setInput('errorKey', 'auth.error.mfa_code_invalid');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="error"]')?.textContent).toContain('[auth.error.mfa_code_invalid]');
  });
});

describe('MfaChallengeComponent', () => {
  it('asks for the code with the challenge label and emits it', () => {
    const { host, instance, fixture } = create(MfaChallengeComponent);
    expect(host.textContent).toContain('[auth.mfa.challenge_required]');
    expect(literalText(fixture)).toBe('');
    const codes: string[] = [];
    instance.submitted.subscribe((c) => codes.push(c));
    typeInto(host, '[data-testid="mfa-code"]', '654321');
    submit(host);
    expect(codes).toEqual(['654321']);
  });
});
