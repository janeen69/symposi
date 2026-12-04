import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { SignInComponent } from './sign-in.component';
import { keyLabels, literalText, submit, typeInto } from './testing';

function create(inputs: Record<string, unknown> = {}) {
  TestBed.resetTestingModule(); // a test may create more than one component
  TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
  const fixture = TestBed.createComponent(SignInComponent);
  fixture.componentRef.setInput('labels', keyLabels);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, instance: fixture.componentInstance };
}

describe('SignInComponent', () => {
  it('offers an emailed code and Google, and nothing else', () => {
    const { host } = create();
    expect(host.querySelector('[data-testid="email"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="google"]')).not.toBeNull();
    expect(host.querySelector('input[type="password"], ion-input[type="password"]')).toBeNull();
    expect(host.querySelector('a[href]')).toBeNull(); // no magic link
  });

  it('shows only label-driven text', () => {
    const email = create();
    expect(literalText(email.fixture)).toBe('');
    const code = create({ step: 'code', errorKey: 'auth.error.code_invalid' });
    expect(literalText(code.fixture)).toBe('');
    expect(code.host.querySelector('[data-testid="error"]')?.textContent).toContain('[auth.error.code_invalid]');
  });

  it('emits the typed email when the form is submitted', () => {
    const { host, instance } = create();
    const emitted: string[] = [];
    instance.codeRequested.subscribe((v) => emitted.push(v));
    typeInto(host, '[data-testid="email"]', '  a@example.test ');
    submit(host);
    expect(emitted).toEqual(['a@example.test']);
  });

  it('emits the typed code in the code step, and lets the person go back', () => {
    const { host, instance } = create({ step: 'code' });
    const codes: string[] = [];
    let back = 0;
    instance.codeSubmitted.subscribe((v) => codes.push(v));
    instance.changeEmail.subscribe(() => back++);
    typeInto(host, '[data-testid="code"]', '12345678');
    submit(host);
    (host.querySelector('[data-testid="use-other-email"]') as HTMLElement).click();
    expect(codes).toEqual(['12345678']);
    expect(back).toBe(1);
  });

  it('emits when Google is chosen, and disables the buttons while busy', () => {
    const { host, instance, fixture } = create();
    let google = 0;
    instance.google.subscribe(() => google++);
    (host.querySelector('[data-testid="google"]') as HTMLElement).click();
    expect(google).toBe(1);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect((host.querySelector('[data-testid="send-code"]') as HTMLElement & { disabled: boolean }).disabled).toBe(true);
  });

  it('shows no error when there is none', () => {
    expect(create().host.querySelector('[data-testid="error"]')).toBeNull();
  });
});
