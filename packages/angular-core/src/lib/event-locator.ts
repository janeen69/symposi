import { InjectionToken } from '@angular/core';

/**
 * Where an event lives in the address bar. Screens use this instead of building URLs, so the
 * scheme can change (a subdomain per event, say) without touching them. Only the path scheme
 * `/e/{slug}` exists today.
 */
export interface EventLocator {
  /** The event slug a URL path points at, or null when it is not an event URL. */
  slugFromUrl(url: string): string | null;
  /** The in-app URL of an event. */
  urlFor(slug: string): string;
}

export const pathEventLocator: EventLocator = {
  slugFromUrl(url) {
    const match = /^\/e\/([^/?#]+)/.exec(url);
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return null;
    }
  },
  urlFor: (slug) => `/e/${encodeURIComponent(slug)}`,
};

export const EVENT_LOCATOR = new InjectionToken<EventLocator>('EVENT_LOCATOR', { providedIn: 'root', factory: () => pathEventLocator });
