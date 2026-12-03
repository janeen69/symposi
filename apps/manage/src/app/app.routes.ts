import { isDevMode } from '@angular/core';
import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  { path: '', loadComponent: () => import('./home/home.page').then((m) => m.HomePage) },
  // Developer run-up screen. Not registered in production builds.
  ...(isDevMode() ? [{ path: 'dev/smoke', loadComponent: () => import('./dev/smoke.page').then((m) => m.ManageSmokePage) } satisfies Route] : []),
];
