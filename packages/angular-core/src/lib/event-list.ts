import { inject } from '@angular/core';
import { RedirectCommand, Router, type ResolveFn } from '@angular/router';
import type { EventSummary } from '@symposi/data-access';
import type { Live } from '@symposi/domain';
import { CACHED_READS } from './cached-reads';
import { EVENT_LIST_STATUSES } from './active-event';
import { EVENT_LOCATOR, type EventLocator } from './event-locator';
import { NETWORK } from './network';
import { SHELL_OPTIONS } from './shell-options';
import { SessionStore } from './session-store';

/** What the event list page starts from, loaded before the page shows. */
/** `live` changes when a background refresh lands (the page shows the loading bar and the new rows). */
export type EventListData = { kind: 'list'; events: EventSummary[]; live?: Live<EventSummary> } | { kind: 'offline' } | { kind: 'error' };

/** The in-app URL of an event; two events with one slug are told apart by their organisation. */
export function eventUrl(locator: EventLocator, event: Pick<EventSummary, 'slug' | 'organisationId'>, all: readonly Pick<EventSummary, 'slug'>[]): string {
  const clash = all.filter((e) => e.slug === event.slug).length > 1;
  return locator.urlFor(event.slug) + (clash ? `?org=${encodeURIComponent(event.organisationId)}` : '');
}

/**
 * Loads the person's events for the list route, from the cache first: stored events show at once
 * and a stale list refreshes in the background. When the app asks for it (attendees) and there is
 * exactly one, redirects straight to it, unless the person just chose "switch event". Makes no
 * request while the stored session is expired and the device is offline (cached events still show).
 *
 * It redirects here, before any page exists, so the list never flashes and no page is left stacked underneath.
 */
export const eventListResolver: ResolveFn<EventListData | RedirectCommand> = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const reads = inject(CACHED_READS);
  const statuses = inject(EVENT_LIST_STATUSES);
  const locator = inject(EVENT_LOCATOR);
  const network = inject(NETWORK);
  const autoOpen = inject(SHELL_OPTIONS).autoOpenSingleEvent;
  const switching = router.getCurrentNavigation()?.extras.state?.['switching'] === true;

  await session.start();
  const live = await reads.myEvents(statuses);
  // Nothing stored yet: wait for the first load, as before the cache existed. Stored events never wait.
  let result = live.get();
  if (result.lastRefreshedAt === null && result.refreshing) result = await live.done();
  if (result.lastRefreshedAt === null) {
    // Never loaded: say why. Offline (or an expired token with no network) is not an error.
    return result.offline || !network.isOnline() ? { kind: 'offline' } : { kind: 'error' };
  }
  if (autoOpen && !switching && result.data.length === 1) {
    return new RedirectCommand(router.parseUrl(eventUrl(locator, result.data[0], result.data)), { replaceUrl: true });
  }
  return { kind: 'list', events: result.data, live };
};
