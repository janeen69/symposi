import { inject } from '@angular/core';
import { RedirectCommand, Router, type ResolveFn } from '@angular/router';
import type { EventSummary } from '@symposi/data-access';
import { EVENT_LIST_STATUSES } from './active-event';
import { EVENT_LOCATOR, type EventLocator } from './event-locator';
import { NETWORK } from './network';
import { SHELL_OPTIONS } from './shell-options';
import { SessionStore } from './session-store';
import { EVENTS_REPOSITORY } from './symposi';

/** What the event list page starts from, loaded before the page shows. */
export type EventListData = { kind: 'list'; events: EventSummary[] } | { kind: 'offline' } | { kind: 'error' };

/** The in-app URL of an event; two events with one slug are told apart by their organisation. */
export function eventUrl(locator: EventLocator, event: Pick<EventSummary, 'slug' | 'organisationId'>, all: readonly Pick<EventSummary, 'slug'>[]): string {
  const clash = all.filter((e) => e.slug === event.slug).length > 1;
  return locator.urlFor(event.slug) + (clash ? `?org=${encodeURIComponent(event.organisationId)}` : '');
}

/**
 * Loads the person's events for the list route. When the app asks for it (attendees) and there is
 * exactly one, redirects straight to it, unless the person just chose "switch event". Makes no
 * request while the stored session is expired and the device is offline.
 *
 * It redirects here, before any page exists, so the list never flashes and no page is left stacked underneath.
 */
export const eventListResolver: ResolveFn<EventListData | RedirectCommand> = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const events = inject(EVENTS_REPOSITORY);
  const statuses = inject(EVENT_LIST_STATUSES);
  const locator = inject(EVENT_LOCATOR);
  const network = inject(NETWORK);
  const autoOpen = inject(SHELL_OPTIONS).autoOpenSingleEvent;
  const switching = router.getCurrentNavigation()?.extras.state?.['switching'] === true;

  await session.start();
  if (session.expired() && !network.isOnline()) return { kind: 'offline' };
  const result = await events.listMine(statuses ? { statuses } : undefined);
  if (!result.ok) return network.isOnline() ? { kind: 'error' } : { kind: 'offline' };
  if (autoOpen && !switching && result.value.length === 1) {
    return new RedirectCommand(router.parseUrl(eventUrl(locator, result.value[0], result.value)), { replaceUrl: true });
  }
  return { kind: 'list', events: result.value };
};
