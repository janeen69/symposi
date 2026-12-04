import { isDevMode } from '@angular/core';
import { Route } from '@angular/router';
import { EventChooserPage, EventListPage, eventListResolver, MfaChallengePage, MfaEnrolPage, SignInPage, eventResolver, requireOrganiserAal2, requireSession } from '@symposi/angular-core';
import { EventShellPage } from './event-shell.page';
import { NoAccessPage } from './no-access.page';

export const appRoutes: Route[] = [
  { path: 'sign-in', component: SignInPage },
  { path: 'mfa/enrol', component: MfaEnrolPage, canActivate: [requireSession] },
  { path: 'mfa/challenge', component: MfaChallengePage, canActivate: [requireSession] },
  { path: 'no-access', component: NoAccessPage, canActivate: [requireSession] },
  // Everything below needs an organiser role and an AAL2 session (a convenience: the database enforces it).
  { path: '', pathMatch: 'full', component: EventListPage, canActivate: [requireOrganiserAal2], resolve: { events: eventListResolver } },
  { path: 'choose-event', component: EventChooserPage, canActivate: [requireOrganiserAal2] },
  { path: 'e/:slug', component: EventShellPage, canActivate: [requireOrganiserAal2], resolve: { event: eventResolver } },
  // Developer run-up screen. Not registered in production builds.
  ...(isDevMode() ? [{ path: 'dev/smoke', loadComponent: () => import('./dev/smoke.page').then((m) => m.ManageSmokePage) } satisfies Route] : []),
  { path: '**', redirectTo: '' },
];
