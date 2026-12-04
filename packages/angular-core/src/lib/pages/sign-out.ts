import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { SessionStore } from '../session-store';

/** Ends the session and goes to the sign-in screen (without a return target: the next person starts clean). */
export function useSignOut(): () => Promise<void> {
  const session = inject(SessionStore);
  const router = inject(Router);
  return async () => {
    await session.signOut();
    await router.navigateByUrl('/sign-in');
  };
}
