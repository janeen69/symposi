import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import type { EventSummary } from '@symposi/data-access';
import { EventListComponent, SignOutBarComponent, type EventListItem } from '@symposi/ui';
import { EVENT_LIST_STATUSES } from '../active-event';
import { eventUrl, type EventListData } from '../event-list';
import { EVENT_LOCATOR } from '../event-locator';
import { NETWORK } from '../network';
import { SessionStore } from '../session-store';
import { EVENTS_REPOSITORY } from '../symposi';
import { DEFAULT_LABELS } from '../shell-options';
import { useSignOut } from './sign-out';

const toItem = (e: EventSummary): EventListItem => ({ id: e.id, slug: e.slug, name: e.name, startDate: e.startDate, endDate: e.endDate, organisationId: e.organisationId });

/**
 * The events the person can open. The route's resolver has already loaded them (and redirected
 * attendees with exactly one), so this page starts with data. It loads again only to recover:
 * after the session is refreshed, or the network returns, when the first load could not run.
 */
@Component({
  selector: 'sym-event-list-page',
  imports: [IonContent, EventListComponent, SignOutBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-sign-out-bar [labels]="labels" (signOut)="signOut()" />
    <ion-content class="ion-padding">
      <sym-event-list [labels]="labels" [events]="events()" [loading]="loading()" [offline]="offline()" (opened)="open($event)" />
    </ion-content>
  `,
})
export class EventListPage {
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly repository = inject(EVENTS_REPOSITORY);
  private readonly statuses = inject(EVENT_LIST_STATUSES);
  private readonly locator = inject(EVENT_LOCATOR);
  private readonly network = inject(NETWORK);
  private readonly route = inject(ActivatedRoute);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly signOut = useSignOut();
  protected readonly events = signal<EventListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly offline = signal(false);
  private summaries: EventSummary[] = [];

  constructor() {
    this.apply(this.route.snapshot.data['events'] as EventListData | undefined);
    // Reacts only to the expired-to-fresh change, never to this page's own offline flag (that would loop while reads fail).
    let wasExpired = this.session.expired();
    effect(() => {
      const expired = this.session.expired();
      const recovered = wasExpired && !expired;
      wasExpired = expired;
      if (recovered) untracked(() => this.offline() && void this.reload());
    });
    // A valid token but no network: the read failed, so try again when the device is back online.
    const stop = this.network.onOnline(() => {
      if (this.offline() && !this.session.expired()) void this.reload();
    });
    inject(DestroyRef).onDestroy(stop);
  }

  /** Ionic keeps this page after it is left and shows the same instance again: take the data the resolver loaded for this visit. */
  ionViewWillEnter(): void {
    this.apply(this.route.snapshot.data['events'] as EventListData | undefined);
  }

  private apply(data: EventListData | undefined): void {
    this.summaries = data?.kind === 'list' ? data.events : [];
    this.events.set(this.summaries.map(toItem));
    this.offline.set(data?.kind === 'offline');
  }

  private async reload(): Promise<void> {
    await this.session.start();
    if (this.session.expired() && !this.network.isOnline()) return;
    this.loading.set(true);
    const result = await this.repository.listMine(this.statuses ? { statuses: this.statuses } : undefined);
    this.loading.set(false);
    if (!result.ok) {
      // The read failed: say so when the cause is the network, instead of "no events".
      this.offline.set(!this.network.isOnline());
      return;
    }
    this.offline.set(false);
    this.summaries = result.value;
    this.events.set(result.value.map(toItem));
  }

  protected open(event: EventListItem): Promise<boolean> {
    return this.router.navigateByUrl(eventUrl(this.locator, event, this.summaries));
  }
}

/** Two events share this address: the person picks one. */
@Component({
  selector: 'sym-event-chooser-page',
  imports: [IonContent, EventListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <sym-event-list [labels]="labels" [events]="events()" [loading]="loading()" titleKey="shell.events.choose_title" introKey="shell.events.choose_intro" (opened)="open($event)" />
    </ion-content>
  `,
})
export class EventChooserPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(SessionStore);
  private readonly repository = inject(EVENTS_REPOSITORY);
  private readonly statuses = inject(EVENT_LIST_STATUSES);
  private readonly locator = inject(EVENT_LOCATOR);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly events = signal<EventListItem[]>([]);
  protected readonly loading = signal(true);

  /** Ionic reuses this page for the next visit, so load the events for this visit's slug each time it is entered. */
  async ionViewWillEnter(): Promise<void> {
    this.loading.set(true);
    this.events.set([]);
    await this.session.start();
    const slug = this.route.snapshot.queryParamMap.get('slug');
    const result = slug ? await this.repository.findBySlug(slug, this.statuses ? { statuses: this.statuses } : undefined) : null;
    this.loading.set(false);
    if (result?.ok) this.events.set(result.value.map(toItem));
  }

  protected open(event: EventListItem): Promise<boolean> {
    return this.router.navigateByUrl(`${this.locator.urlFor(event.slug)}?org=${encodeURIComponent(event.organisationId)}`, { replaceUrl: true });
  }
}
