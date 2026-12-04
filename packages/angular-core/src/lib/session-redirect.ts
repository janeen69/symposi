import { inject, provideAppInitializer, effect, type EnvironmentProviders } from '@angular/core';
import { Router } from '@angular/router';
import { SessionStore } from './session-store';

/**
 * When the session ends somewhere else (another tab, a revoked refresh token) while the person is
 * on a protected screen, send them to sign-in, keeping where they were. Waits for the first
 * navigation so it never competes with a guard's own redirect for a deep link.
 */
export function provideSignedOutRedirect(): EnvironmentProviders {
  return provideAppInitializer(() => {
    const store = inject(SessionStore);
    const router = inject(Router);
    effect(() => {
      if (store.status() !== 'signedOut' || !router.navigated || router.url.startsWith('/sign-in')) return;
      void router.navigate(['/sign-in'], { queryParams: { returnTo: router.url } });
    });
  });
}
