import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output } from '@angular/core';
import { IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonMenu, IonMenuButton, IonMenuToggle, IonSplitPane, IonTitle, IonToolbar } from '@ionic/angular';
import type { Labels } from './labels';
import type { MenuEntry } from './menu';
import { applyEventTheme, type EventColours } from './theme';

/** Applies the event colours to the shell's own element, so they cannot leak to another event or to `:root`. */
function useEventTheme(colours: () => EventColours | null) {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  effect(() => applyEventTheme(host, colours() ?? {}));
}

let nextMenuId = 0;

/**
 * The attendee layout: a header with a menu button and the event name, the content, and a side
 * menu drawn from configuration (`entries`): the event's areas first, then the actions (switch event,
 * sign out) last. The menu overlays the content and is closed by default. Mobile-first, usable from 360px.
 * Presentation only: it reports what was chosen and the page does the routing.
 */
@Component({
  selector: 'sym-attendee-shell',
  imports: [IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonMenu, IonMenuButton, IonMenuToggle, IonTitle, IonToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-menu [contentId]="contentId" data-testid="menu">
      <ion-header>
        <ion-toolbar color="primary"><ion-title>{{ title() }}</ion-title></ion-toolbar>
      </ion-header>
      <ion-content>
        <ion-list>
          <ion-menu-toggle [autoHide]="false">
            @for (entry of entries(); track entry.id) {
              <ion-item
                button
                [detail]="false"
                [attr.data-testid]="entry.action ? entry.id : 'menu-' + entry.id"
                [attr.aria-current]="entry.id === activeId() ? 'page' : null"
                [color]="entry.id === activeId() ? 'primary' : null"
                (click)="choose(entry)"
              >
                @if (entry.icon) { <ion-icon slot="start" [name]="entry.icon" aria-hidden="true" /> }
                <ion-label>{{ labels().t(entry.labelKey) }}</ion-label>
              </ion-item>
            }
          </ion-menu-toggle>
        </ion-list>
      </ion-content>
    </ion-menu>
    <div class="ion-page" [id]="contentId">
      <ion-header>
        <ion-toolbar color="primary">
          <ion-buttons slot="start"><ion-menu-button data-testid="menu-toggle" [attr.aria-label]="labels().t('nav.menu')" /></ion-buttons>
          <ion-title data-testid="shell-title">{{ title() }}</ion-title>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding"><ng-content /></ion-content>
    </div>
  `,
  styles: `:host { display: contents; }`,
  host: { class: 'sym-shell' },
})
export class AttendeeShellComponent {
  readonly labels = input.required<Labels>();
  /** The event name, or a neutral title when no event is open. */
  readonly title = input.required<string>();
  readonly colours = input<EventColours | null>(null);
  /** The menu, in order. */
  readonly entries = input<readonly MenuEntry[]>([]);
  /** The `id` of the entry for the area that is open. */
  readonly activeId = input<string | null>(null);
  readonly navigate = output<MenuEntry>();
  readonly signOut = output<void>();
  readonly switchEvent = output<void>();

  /** Unique per shell: pages can be stacked while one event replaces another. */
  protected readonly contentId = `attendee-main-${nextMenuId++}`;

  constructor() {
    useEventTheme(() => this.colours());
  }

  protected choose(entry: MenuEntry): void {
    if (entry.action === 'signOut') this.signOut.emit();
    else if (entry.action === 'switchEvent') this.switchEvent.emit();
    else this.navigate.emit(entry);
  }
}

/**
 * The organiser layout: a split pane with the menu beside the content from 1024px, and a menu
 * behind a toggle below it.
 */
@Component({
  selector: 'sym-manage-shell',
  imports: [IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonMenu, IonMenuButton, IonMenuToggle, IonSplitPane, IonTitle, IonToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-split-pane contentId="manage-main" [when]="splitPaneQuery">
      <ion-menu contentId="manage-main" data-testid="menu">
        <ion-header>
          <ion-toolbar color="primary"><ion-title>{{ labels().t('shell.manage.menu') }}</ion-title></ion-toolbar>
        </ion-header>
        <ion-content>
          <ion-list>
            <ion-menu-toggle [autoHide]="false">
              @for (entry of entries(); track entry.id) {
                <ion-item
                  button
                  [detail]="false"
                  [attr.data-testid]="'menu-' + entry.id"
                  [attr.aria-current]="entry.id === activeId() ? 'page' : null"
                  [color]="entry.id === activeId() ? 'primary' : null"
                  (click)="choose(entry)"
                >
                  @if (entry.icon) { <ion-icon slot="start" [name]="entry.icon" aria-hidden="true" /> }
                  <ion-label>{{ labels().t(entry.labelKey) }}</ion-label>
                </ion-item>
              }
            </ion-menu-toggle>
          </ion-list>
        </ion-content>
      </ion-menu>
      <div class="ion-page" id="manage-main">
        <ion-header>
          <ion-toolbar color="primary">
            <ion-buttons slot="start"><ion-menu-button data-testid="menu-toggle" /></ion-buttons>
            <ion-title data-testid="shell-title">{{ title() }}</ion-title>
          </ion-toolbar>
        </ion-header>
        <ion-content class="ion-padding">
          @if (readOnly()) {
            <p data-testid="read-only" role="status">{{ labels().t('shell.manage.read_only') }}</p>
          }
          <ng-content />
        </ion-content>
      </div>
    </ion-split-pane>
  `,
  styles: `:host { display: contents; }`,
  host: { class: 'sym-shell' },
})
export class ManageShellComponent {
  /** Where the menu moves beside the content. */
  static readonly SPLIT_PANE_QUERY = '(min-width: 1024px)';
  protected readonly splitPaneQuery = ManageShellComponent.SPLIT_PANE_QUERY;

  readonly labels = input.required<Labels>();
  readonly title = input.required<string>();
  readonly colours = input<EventColours | null>(null);
  /** Viewers see a notice and no editing entry points. */
  readonly readOnly = input(false);
  /** The menu, in order: the areas first, then the actions ("Your events", "Sign out"). */
  readonly entries = input<readonly MenuEntry[]>([]);
  /** The `id` of the entry for the area that is open. */
  readonly activeId = input<string | null>(null);
  readonly navigate = output<MenuEntry>();
  readonly signOut = output<void>();
  readonly showEvents = output<void>();

  constructor() {
    useEventTheme(() => this.colours());
  }

  protected choose(entry: MenuEntry): void {
    if (entry.action === 'signOut') this.signOut.emit();
    else if (entry.action === 'showEvents') this.showEvents.emit();
    else this.navigate.emit(entry);
  }
}
