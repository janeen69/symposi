import { isDevMode } from '@angular/core';
import { Route } from '@angular/router';
import { EventChooserPage, EventListPage, eventListResolver, SignInPage, eventResolver, requireSession } from '@symposi/angular-core';
import { EventShellPage } from './event-shell.page';

export const appRoutes: Route[] = [
  { path: 'sign-in', component: SignInPage },
  { path: '', pathMatch: 'full', component: EventListPage, canActivate: [requireSession], resolve: { events: eventListResolver } },
  { path: 'choose-event', component: EventChooserPage, canActivate: [requireSession] },
  // One event per address, /e/{slug}. The resolver loads it (and its labels) before the page shows.
  // Its areas are children, loaded on demand; the event is resolved once for all of them.
  {
    path: 'e/:slug',
    component: EventShellPage,
    canActivate: [requireSession],
    resolve: { event: eventResolver },
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./event/event-home.page').then((m) => m.EventHomePage) },
      { path: 'schedule', loadComponent: () => import('./event/schedule.page').then((m) => m.SchedulePage) },
      { path: 'schedule/:sessionId', loadComponent: () => import('./event/session.page').then((m) => m.SessionPage) },
      { path: 'polls', loadComponent: () => import('./event/polls.page').then((m) => m.PollsPage) },
      { path: 'polls/:pollId', loadComponent: () => import('./event/poll.page').then((m) => m.PollPage) },
      { path: 'pages', loadComponent: () => import('./event/info-pages.page').then((m) => m.InfoPagesPage) },
      { path: 'pages/:pageSlug', loadComponent: () => import('./event/info-page.page').then((m) => m.InfoPagePage) },
      { path: 'faq', loadComponent: () => import('./event/faq.page').then((m) => m.FaqPage) },
      { path: 'venues', loadComponent: () => import('./event/venues.page').then((m) => m.VenuesPage) },
      { path: '**', redirectTo: '' },
    ],
  },
  // Developer run-up screen. Not registered in production builds.
  ...(isDevMode() ? [{ path: 'dev/smoke', loadComponent: () => import('./dev/smoke.page').then((m) => m.SmokePage) } satisfies Route] : []),
  { path: '**', redirectTo: '' },
];
