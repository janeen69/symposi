import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import type { EventSummary } from '@symposi/data-access';
import type { CachedResult, Live } from '@symposi/domain';
import { EventListComponent, RefreshButtonComponent, RefreshIndicatorComponent, SignOutBarComponent, type EventListItem } from '@symposi/ui';
import { EVENT_LIST_STATUSES } from '../active-event';
import { CACHED_READS } from '../cached-reads';
import { eventUrl, type EventListData } from '../event-list';
import { EVENT_LOCATOR } from '../event-locator';
import { NETWORK } from '../network';
import { SessionStore } from '../session-store';
import { DEFAULT_LABELS, SHELL_OPTIONS } from '../shell-options';
import { useSignOut } from './sign-out';

const toItem = (e: EventSummary): EventListItem => ({ id: e.id, slug: e.slug, name: e.name, startDate: e.startDate, endDate: e.endDate, organisationId: e.organisationId });

/**
 * The events the person can open. The route's resolver has already loaded them (and redirected
 * attendees with exactly one), so this page starts with data. It loads again only to recover:
 * after the session is refreshed, or the network returns, when the first load could not run.
 */
@Component({
  selector: 'sym-event-list-page',
  imports: [IonContent, EventListComponent, RefreshButtonComponent, RefreshIndicatorComponent, SignOutBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-sign-out-bar [labels]="labels" (signOut)="signOut()" />
    <ion-content class="ion-padding">
      @if (showRefresh) {
        <sym-refresh-indicator [labels]="labels" [refreshing]="refreshing()" [lastRefreshedAt]="lastRefreshedAt()" [failed]="failed()" [offline]="stale()" />
        <sym-refresh-button [labels]="labels" [refreshing]="refreshing()" [nextRefreshAllowedAt]="nextRefreshAllowedAt()" (refresh)="refresh()" />
      }
      <sym-event-list [labels]="labels" [events]="events()" [loading]="loading()" [offline]="offline()" (opened)="open($event)" />
    </ion-content>
  `,
})
export class EventListPage {
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly reads = inject(CACHED_READS);
  private readonly statuses = inject(EVENT_LIST_STATUSES);
  private readonly locator = inject(EVENT_LOCATOR);
  private readonly network = inject(NETWORK);
  private readonly route = inject(ActivatedRoute);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly showRefresh = inject(SHELL_OPTIONS).showRefresh === true;
  protected readonly signOut = useSignOut();
  protected readonly events = signal<EventListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly offline = signal(false);
  /** A refresh is in progress while the stored events are shown. */
  protected readonly refreshing = signal(false);
  protected readonly lastRefreshedAt = signal<number | null>(null);
  protected readonly nextRefreshAllowedAt = signal<number | null>(null);
  protected readonly failed = signal(false);
  /** Stored events are shown but the device cannot refresh them. */
  protected readonly stale = signal(false);
  private summaries: EventSummary[] = [];
  private stopWatching: (() => void) | null = null;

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
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.stopWatching?.();
    });
  }

  /** Ionic keeps this page after it is left and shows the same instance again: take the data the resolver loaded for this visit. */
  ionViewWillEnter(): void {
    this.apply(this.route.snapshot.data['events'] as EventListData | undefined);
  }

  private apply(data: EventListData | undefined): void {
    this.stopWatching?.();
    this.stopWatching = null;
    this.summaries = data?.kind === 'list' ? data.events : [];
    this.events.set(this.summaries.map(toItem));
    this.offline.set(data?.kind === 'offline');
    this.refreshing.set(false);
    this.failed.set(false);
    this.stale.set(false);
    if (data?.kind === 'list' && data.live) this.watch(data.live);
  }

  /** Follows the cache: the stored rows are already on screen; the fresh ones replace them when the refresh lands. */
  private watch(live: Live<EventSummary>): void {
    this.stopWatching?.();
    this.show(live.get());
    this.stopWatching = live.subscribe((r) => this.show(r));
  }

  private show(r: CachedResult<EventSummary>): void {
    this.summaries = r.data;
    this.events.set(r.data.map(toItem));
    this.refreshing.set(r.refreshing);
    this.lastRefreshedAt.set(r.lastRefreshedAt);
    this.nextRefreshAllowedAt.set(r.nextRefreshAllowedAt);
    this.failed.set(r.error !== null);
    this.offline.set(r.lastRefreshedAt === null && r.offline);
    this.stale.set(r.lastRefreshedAt !== null && r.offline);
  }

  private async reload(): Promise<void> {
    await this.session.start();
    if (this.session.expired() && !this.network.isOnline()) return;
    this.loading.set(true);
    const live = await this.reads.myEvents(this.statuses);
    if (live.get().lastRefreshedAt === null && live.get().refreshing) await live.done();
    this.loading.set(false);
    const r = live.get();
    if (r.lastRefreshedAt === null) {
      // The read failed: say so when the cause is the network, instead of "no events".
      this.offline.set(r.offline || !this.network.isOnline());
      return;
    }
    this.watch(live);
  }

  /** The refresh button. Refused, with no request, inside the table's minimum interval. */
  protected async refresh(): Promise<void> {
    this.show(await this.reads.refreshMyEvents(this.statuses));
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
  private readonly reads = inject(CACHED_READS);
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
    const result = slug ? await this.reads.eventsBySlug(slug, this.statuses) : null;
    this.loading.set(false);
    if (result?.state === 'ok') this.events.set(result.events.map(toItem));
  }

  protected open(event: EventListItem): Promise<boolean> {
    return this.router.navigateByUrl(`${this.locator.urlFor(event.slug)}?org=${encodeURIComponent(event.organisationId)}`, { replaceUrl: true });
  }
}
