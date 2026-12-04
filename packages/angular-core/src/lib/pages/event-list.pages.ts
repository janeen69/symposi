import { ChangeDetectionStrategy, Component, OnInit, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import type { EventSummary } from '@symposi/data-access';
import { EventListComponent, type EventListItem } from '@symposi/ui';
import { EVENT_LIST_STATUSES } from '../active-event';
import { EVENT_LOCATOR } from '../event-locator';
import { NETWORK } from '../network';
import { SessionStore } from '../session-store';
import { EVENTS_REPOSITORY } from '../symposi';
import { DEFAULT_LABELS, SHELL_OPTIONS } from './shell-options';

const toItem = (e: EventSummary): EventListItem => ({ id: e.id, slug: e.slug, name: e.name, startDate: e.startDate, endDate: e.endDate, organisationId: e.organisationId });

/** The in-app URL of an event; two events with one slug are told apart by their organisation. */
function urlFor(locator: { urlFor(slug: string): string }, event: EventListItem, all: EventListItem[]): string {
  const clash = all.filter((e) => e.slug === event.slug).length > 1;
  return locator.urlFor(event.slug) + (clash ? `?org=${encodeURIComponent(event.organisationId)}` : '');
}

/**
 * The events the person can open. Attendees with exactly one go straight to it; organisers always
 * see the list. Makes no request while the stored session is expired and the device is offline.
 */
@Component({
  selector: 'sym-event-list-page',
  imports: [IonContent, EventListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-content class="ion-padding">
      <sym-event-list [labels]="labels" [events]="events()" [loading]="loading()" [offline]="offline()" (opened)="open($event)" />
    </ion-content>
  `,
})
export class EventListPage implements OnInit {
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly repository = inject(EVENTS_REPOSITORY);
  private readonly statuses = inject(EVENT_LIST_STATUSES);
  private readonly options = inject(SHELL_OPTIONS);
  private readonly locator = inject(EVENT_LOCATOR);
  private readonly network = inject(NETWORK);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly events = signal<EventListItem[]>([]);
  protected readonly loading = signal(true);
  protected readonly offline = signal(false);
  // Set when the person chose "switch event" from inside an event, so a single event is not reopened at once.
  private readonly switching = inject(Router).getCurrentNavigation()?.extras.state?.['switching'] === true;

  constructor() {
    // The network came back and the session was refreshed: load what could not be loaded offline.
    effect(() => {
      if (!this.session.expired() && this.offline()) untracked(() => void this.load());
    });
  }

  ngOnInit(): Promise<void> {
    return this.load();
  }

  private async load(): Promise<void> {
    await this.session.start();
    if (this.session.expired() && !this.network.isOnline()) {
      this.offline.set(true);
      this.loading.set(false);
      return;
    }
    this.offline.set(false);
    this.loading.set(true);
    const result = await this.repository.listMine(this.statuses ? { statuses: this.statuses } : undefined);
    this.loading.set(false);
    if (!result.ok) return;
    const items = result.value.map(toItem);
    this.events.set(items);
    if (this.options.autoOpenSingleEvent && !this.switching && items.length === 1) await this.open(items[0]);
  }

  protected open(event: EventListItem): Promise<boolean> {
    return this.router.navigateByUrl(urlFor(this.locator, event, this.events()), { replaceUrl: true });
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
export class EventChooserPage implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(SessionStore);
  private readonly repository = inject(EVENTS_REPOSITORY);
  private readonly statuses = inject(EVENT_LIST_STATUSES);
  private readonly locator = inject(EVENT_LOCATOR);

  protected readonly labels = DEFAULT_LABELS;
  protected readonly events = signal<EventListItem[]>([]);
  protected readonly loading = signal(true);

  async ngOnInit(): Promise<void> {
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
