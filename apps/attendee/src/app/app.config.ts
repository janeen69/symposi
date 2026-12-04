import { ApplicationConfig, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { provideIonicAngular } from '@ionic/angular';
import { EVENT_LIST_STATUSES, SHELL_OPTIONS, provideSignedOutRedirect, provideSymposi } from '@symposi/angular-core';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';
import { provideOffline } from './offline.providers';

export const appConfig: ApplicationConfig = {
  providers: [
    // Zoneless: no zone.js. Ionic 9 runs without it; provideBrowserGlobalErrorListeners reports errors.
    provideBrowserGlobalErrorListeners(),
    provideIonicAngular(),
    provideRouter(appRoutes),
    provideSignedOutRedirect(),
    // Attendees open only current events; a person who is also an organiser would otherwise see drafts here.
    { provide: EVENT_LIST_STATUSES, useValue: ['published', 'live'] },
    // A person with exactly one event goes straight to it.
    { provide: SHELL_OPTIONS, useValue: { autoOpenSingleEvent: true, showRefresh: true } },
    // Events and labels are read from the local cache and refreshed only when stale (packages/offline).
    provideOffline(),
    provideSymposi({ supabaseUrl: environment.supabaseUrl, supabaseAnonKey: environment.supabaseAnonKey }),
    // App shell caching for offline use. Production builds only (the dev server has no ngsw.json).
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
  ],
};
