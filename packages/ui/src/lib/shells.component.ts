import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output } from '@angular/core';
import { IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonLabel, IonMenu, IonMenuButton, IonMenuToggle, IonItem, IonList, IonSplitPane, IonTabBar, IonTabButton, IonTitle, IonToolbar } from '@ionic/angular';
import type { Labels } from './labels';
import { applyEventTheme, type EventColours } from './theme';

/** Applies the event colours to the shell's own element, so they cannot leak to another event or to `:root`. */
function useEventTheme(colours: () => EventColours | null) {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  effect(() => applyEventTheme(host, colours() ?? {}));
}

/**
 * The attendee layout: header with the event name, content, and a bottom tab bar (one tab for now).
 * Mobile-first, usable from 360px.
 */
@Component({
  selector: 'sym-attendee-shell',
  imports: [IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonLabel, IonTabBar, IonTabButton, IonTitle, IonToolbar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title data-testid="shell-title">{{ title() }}</ion-title>
        <ion-buttons slot="end">
          <ion-button data-testid="sign-out" (click)="signOut.emit()">{{ labels().t('shell.signout') }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding"><ng-content /></ion-content>
    @if (showTabs()) {
      <ion-footer>
        <ion-tab-bar slot="bottom" selected-tab="events">
          <ion-tab-button tab="events" data-testid="switch-event" (click)="switchEvent.emit()">
            <ion-label>{{ labels().t('shell.events.switch') }}</ion-label>
          </ion-tab-button>
        </ion-tab-bar>
      </ion-footer>
    }
  `,
  styles: `:host { display: contents; }`,
  host: { class: 'sym-shell' },
})
export class AttendeeShellComponent {
  readonly labels = input.required<Labels>();
  /** The event name, or a neutral title when no event is open. */
  readonly title = input.required<string>();
  readonly colours = input<EventColours | null>(null);
  readonly showTabs = input(true);
  readonly signOut = output<void>();
  readonly switchEvent = output<void>();

  constructor() {
    useEventTheme(() => this.colours());
  }
}

/**
 * The organiser layout: a split pane with the menu beside the content from 1024px, and a menu
 * behind a toggle below it.
 */
@Component({
  selector: 'sym-manage-shell',
  imports: [IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonMenu, IonMenuButton, IonMenuToggle, IonSplitPane, IonTitle, IonToolbar],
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
              <ion-item button data-testid="menu-events" (click)="showEvents.emit()"><ion-label>{{ labels().t('shell.events.title') }}</ion-label></ion-item>
              <ion-item button data-testid="menu-sign-out" (click)="signOut.emit()"><ion-label>{{ labels().t('shell.signout') }}</ion-label></ion-item>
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
  readonly signOut = output<void>();
  readonly showEvents = output<void>();

  constructor() {
    useEventTheme(() => this.colours());
  }
}
