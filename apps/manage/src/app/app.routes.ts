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
  // The event's areas are children, loaded on demand; the event is resolved once for all of them.
  {
    path: 'e/:slug',
    component: EventShellPage,
    canActivate: [requireOrganiserAal2],
    resolve: { event: eventResolver },
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./event/overview.page').then((m) => m.OverviewPage) },
      { path: 'pages', loadComponent: () => import('./event/pages-list.page').then((m) => m.PagesListPage) },
      { path: 'pages/new', loadComponent: () => import('./event/page-edit.page').then((m) => m.PageEditPage) },
      { path: 'pages/:id', loadComponent: () => import('./event/page-edit.page').then((m) => m.PageEditPage) },
      { path: 'faq', loadComponent: () => import('./event/faq.page').then((m) => m.FaqEditPage) },
      { path: 'venues', loadComponent: () => import('./event/venues.page').then((m) => m.VenuesEditPage) },
      { path: 'sessions', loadComponent: () => import('./event/sessions-list.page').then((m) => m.SessionsListPage) },
      { path: 'sessions/new', loadComponent: () => import('./event/session-edit.page').then((m) => m.SessionEditPage) },
      { path: 'sessions/:id', loadComponent: () => import('./event/session-edit.page').then((m) => m.SessionEditPage) },
      { path: 'speakers', loadComponent: () => import('./event/speakers.page').then((m) => m.SpeakersEditPage) },
      { path: 'lists', loadComponent: () => import('./event/lists.page').then((m) => m.ListsEditPage) },
      { path: 'polls', loadComponent: () => import('./event/polls-list.page').then((m) => m.PollsListPage) },
      { path: 'polls/new', loadComponent: () => import('./event/poll-edit.page').then((m) => m.PollEditPage) },
      { path: 'polls/:id', loadComponent: () => import('./event/poll-edit.page').then((m) => m.PollEditPage) },
      { path: 'feedback', loadComponent: () => import('./event/feedback.page').then((m) => m.FeedbackPage) },
      { path: 'feedback/:sessionId', loadComponent: () => import('./event/feedback.page').then((m) => m.FeedbackPage) },
      { path: 'wording', loadComponent: () => import('./event/wording.page').then((m) => m.WordingPage) },
      { path: '**', redirectTo: '' },
    ],
  },
  // Developer run-up screen. Not registered in production builds.
  ...(isDevMode() ? [{ path: 'dev/smoke', loadComponent: () => import('./dev/smoke.page').then((m) => m.ManageSmokePage) } satisfies Route] : []),
  { path: '**', redirectTo: '' },
];
