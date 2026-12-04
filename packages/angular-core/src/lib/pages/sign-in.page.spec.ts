import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { SessionStore } from '../session-store';
import { SignInPage } from './sign-in.page';

function setup(options: { query?: Record<string, string>; requestOk?: boolean; verifyOk?: boolean } = {}) {
  const status = signal<'starting' | 'signedOut' | 'signedIn'>('signedOut');
  const store = {
    status,
    start: async () => undefined,
    requestCode: vi.fn(async () => (options.requestOk === false ? { ok: false, labelKey: 'auth.error.too_many_requests' } : { ok: true })),
    verifyCode: vi.fn(async () => {
      if (options.verifyOk === false) return { ok: false, labelKey: 'auth.error.code_invalid' };
      status.set('signedIn');
      return { ok: true };
    }),
    signInWithGoogle: vi.fn(async () => ({ ok: true })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
      { provide: SessionStore, useValue: store },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SignInPage);
  fixture.detectChanges();
  return { store, navigate, fixture, host: fixture.nativeElement as HTMLElement, page: fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => unknown> };
}

const settle = () => new Promise((r) => setTimeout(r, 5));

describe('SignInPage', () => {
  it('asks for an email address first, with the neutral default wording', () => {
    const { host } = setup();
    expect(host.querySelector('[data-testid="sign-in-title"]')?.textContent).toBe('Sign in');
    expect(host.querySelector('[data-testid="email"]')).not.toBeNull();
  });

  it('rejects an address without @ locally, then moves to the code step when the code is sent', async () => {
    const { page, store, fixture, host } = setup();
    await page['requestCode']('nope');
    fixture.detectChanges();
    expect(store.requestCode).not.toHaveBeenCalled();
    expect(host.querySelector('[data-testid="error"]')?.textContent).toBe('Enter a valid email address.');
    await page['requestCode']('a@example.test');
    fixture.detectChanges();
    expect(store.requestCode).toHaveBeenCalledWith('a@example.test');
    expect(host.querySelector('[data-testid="code"]')).not.toBeNull();
  });

  it('shows the error for a refused code request and stays on the email step', async () => {
    const { page, fixture, host } = setup({ requestOk: false });
    await page['requestCode']('a@example.test');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="error"]')?.textContent).toBe('Too many requests. Please wait a minute and try again.');
    expect(host.querySelector('[data-testid="email"]')).not.toBeNull();
  });

  it('a wrong code shows the error and goes nowhere', async () => {
    const { page, fixture, host, navigate } = setup({ verifyOk: false });
    await page['requestCode']('a@example.test');
    await page['verify']('00000000');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="error"]')?.textContent).toBe('That code is not valid or has expired. Check it and try again.');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('after signing in it goes where the person was heading', async () => {
    const { page, navigate, fixture } = setup({ query: { returnTo: '/e/spring-summit' } });
    await page['requestCode']('a@example.test');
    await page['verify']('12345678');
    fixture.detectChanges();
    await settle();
    expect(navigate).toHaveBeenCalledWith('/e/spring-summit');
  });

  it('an unsafe return target is ignored', async () => {
    const { page, navigate, fixture } = setup({ query: { returnTo: 'https://evil.example/' } });
    await page['requestCode']('a@example.test');
    await page['verify']('12345678');
    fixture.detectChanges();
    await settle();
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('Google redirects back to the app origin and remembers a safe target', async () => {
    const { page, store } = setup({ query: { returnTo: '/e/x' } });
    await page['google']();
    expect(store.signInWithGoogle).toHaveBeenCalledWith(`${window.location.origin}/`);
    expect(sessionStorage.getItem('symposi.returnTo')).toBe('/e/x');
    sessionStorage.removeItem('symposi.returnTo');
  });

  it('is clean again when Ionic re-enters the same instance after a sign-out', async () => {
    const { page, fixture, host } = setup();
    await page['requestCode']('a@example.test');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="code"]')).not.toBeNull();
    (fixture.componentInstance as unknown as { ionViewWillEnter(): void }).ionViewWillEnter();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="email"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="error"]')).toBeNull();
  });
});
