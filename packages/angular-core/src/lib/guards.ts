import { inject } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { mfaStep } from '@symposi/auth';
import { SessionStore } from './session-store';

/**
 * Route guards are for navigation only. They choose which screen to show; the database decides
 * every request, so a client that skips a guard still gets nothing.
 */

async function signInRedirect(url: string): Promise<UrlTree | null> {
  const session = inject(SessionStore);
  const router = inject(Router);
  await session.start();
  return session.status() === 'signedIn' ? null : router.createUrlTree(['/sign-in'], { queryParams: { returnTo: url } });
}

/** Signed-out people go to the sign-in screen and come back to where they were heading. */
export const requireSession: CanActivateFn = async (_route, state) => (await signInRedirect(state.url)) ?? true;

/**
 * For the manage app: organiser screens need a session at AAL2. Someone with no organiser role at
 * all is shown the no-access page; an organiser with a verified factor is sent to the challenge,
 * one without a factor to enrolment.
 */
export const requireOrganiserAal2: CanActivateFn = async (_route, state) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const signedOut = await signInRedirect(state.url);
  if (signedOut) return signedOut;

  if (!session.hints().isOrganiserSomewhere) return router.createUrlTree(['/no-access']);
  const step = mfaStep(true, session.assurance());
  if (step.action === 'none') return true;
  return router.createUrlTree([step.action === 'challenge' ? '/mfa/challenge' : '/mfa/enrol'], { queryParams: { returnTo: state.url } });
};
