import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { provideSignedOutRedirect, provideSymposi } from '@symposi/angular-core';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    // Zoneless: no zone.js. Ionic 9 runs without it; provideBrowserGlobalErrorListeners reports errors.
    provideBrowserGlobalErrorListeners(),
    provideIonicAngular(),
    provideRouter(appRoutes),
    provideSignedOutRedirect(),
    provideSymposi({ supabaseUrl: environment.supabaseUrl, supabaseAnonKey: environment.supabaseAnonKey }),
  ],
};
