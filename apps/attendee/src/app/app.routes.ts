import { isDevMode } from '@angular/core';
import { Route } from '@angular/router';
import { EventChooserPage, EventListPage, eventListResolver, SignInPage, eventResolver, requireSession } from '@symposi/angular-core';
import { EventShellPage } from './event-shell.page';

export const appRoutes: Route[] = [
  { path: 'sign-in', component: SignInPage },
  { path: '', pathMatch: 'full', component: EventListPage, canActivate: [requireSession], resolve: { events: eventListResolver } },
  { path: 'choose-event', component: EventChooserPage, canActivate: [requireSession] },
  // One event per address, /e/{slug}. The resolver loads it (and its labels) before the page shows.
  { path: 'e/:slug', component: EventShellPage, canActivate: [requireSession], resolve: { event: eventResolver } },
  // Developer run-up screen. Not registered in production builds.
  ...(isDevMode() ? [{ path: 'dev/smoke', loadComponent: () => import('./dev/smoke.page').then((m) => m.SmokePage) } satisfies Route] : []),
  { path: '**', redirectTo: '' },
];
