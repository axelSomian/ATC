import { ApplicationConfig, APP_INITIALIZER, LOCALE_ID } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';

// Dates et nombres en français partout (DatePipe : « 25 novembre », DecimalPipe : « 1 500 »).
registerLocaleData(localeFr);
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { errorLogInterceptor } from './core/interceptors/error-log.interceptor';
import { observabilityProviders } from './core/observability';
import { AuthService } from './core/services/auth.service';
import { ReferenceService } from './core/services/reference.service';

function initApp(authService: AuthService, referenceService: ReferenceService) {
  return () => {
    referenceService.load();
    authService.tryRestoreSession();
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: 'fr-FR' },
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor, errorLogInterceptor])),
    ...observabilityProviders(),
    {
      provide: APP_INITIALIZER,
      useFactory: initApp,
      deps: [AuthService, ReferenceService],
      multi: true,
    },
  ],
};
