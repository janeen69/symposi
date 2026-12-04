import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { RedirectCommand, Router, type ResolveFn } from '@angular/router';
import type { EventSummary } from '@symposi/data-access';
import type { EventStatus } from '@symposi/domain';
import { createEventLabelResolver, type EventLabelResolver } from '@symposi/labels';
import { NETWORK } from './network';
import { SessionStore } from './session-store';
import { EVENTS_REPOSITORY, LABELS_REPOSITORY } from './symposi';

/**
 * Which event statuses the app lists and opens. The attendee app sets published and live: a person
 * who is also an organiser still sees their drafts through RLS, but attendees never open them.
 * Leave unset (manage) to show everything the database lets the caller read.
 */
export const EVENT_LIST_STATUSES = new InjectionToken<readonly EventStatus[] | undefined>('EVENT_LIST_STATUSES', { providedIn: 'root', factory: () => undefined });

export type EventResolution =
  | { kind: 'found'; event: EventSummary; labels: EventLabelResolver }
  | { kind: 'notFound' } // an unknown slug and one the person cannot read look the same, on purpose
  | { kind: 'offline' }
  | { kind: 'error' };

/**
 * The one event that is open. Exactly one at a time: it is emptied before the next event loads,
 * so data, wording and (because the theme is set on the shell element) colours of one event are
 * never visible in another.
 */
@Injectable({ providedIn: 'root' })
export class ActiveEventStore {
  readonly resolution = signal<EventResolution | null>(null);
  readonly event = computed(() => {
    const r = this.resolution();
    return r?.kind === 'found' ? r.event : null;
  });
  readonly labels = computed(() => {
    const r = this.resolution();
    return r?.kind === 'found' ? r.labels : null;
  });

  clear(): void {
    this.resolution.set(null);
  }
}

/**
 * Resolves `/e/:slug` among the events the person can already read. Two events can share a slug
 * (it is unique per organisation only): `?org=` picks one, otherwise the person is sent to the
 * chooser. Per-event label overrides load with the event; if they cannot, defaults are used.
 */
export const eventResolver: ResolveFn<EventResolution | RedirectCommand> = async (route) => {
  const store = inject(ActiveEventStore);
  const session = inject(SessionStore);
  const router = inject(Router);
  const events = inject(EVENTS_REPOSITORY);
  const labelsRepo = inject(LABELS_REPOSITORY);
  const statuses = inject(EVENT_LIST_STATUSES);
  const network = inject(NETWORK);

  store.clear();
  const finish = (resolution: EventResolution) => {
    store.resolution.set(resolution);
    return resolution;
  };

  await session.start();
  if (session.expired() && !network.isOnline()) return finish({ kind: 'offline' });

  const slug = route.paramMap.get('slug');
  if (!slug) return finish({ kind: 'notFound' });
  const found = await events.findBySlug(slug, statuses ? { statuses } : undefined);
  if (!found.ok) return finish({ kind: 'error' });

  const org = route.queryParamMap.get('org');
  const candidates = org ? found.value.filter((e) => e.organisationId === org) : found.value;
  if (candidates.length === 0) return finish({ kind: 'notFound' });
  if (candidates.length > 1) return new RedirectCommand(router.createUrlTree(['/choose-event'], { queryParams: { slug } }));

  const event = candidates[0];
  const overrides = await labelsRepo.listOverrides(event.id);
  return finish({ kind: 'found', event, labels: createEventLabelResolver(event.id, overrides.ok ? overrides.value : []) });
};
