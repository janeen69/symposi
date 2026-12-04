import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { filter, map, startWith } from 'rxjs';
import { ActiveEventStore, DEFAULT_LABELS, EditingStore, SessionStore } from '@symposi/angular-core';
import { ManageShellComponent, NotFoundComponent, type MenuEntry } from '@symposi/ui';
import { MANAGE_MENU, activeAreaId } from './event/menu';

/** One event inside the manage shell: split pane with a side menu from 1024px. */
@Component({
  selector: 'sym-event-shell-page',
  imports: [IonContent, RouterOutlet, ManageShellComponent, NotFoundComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active.event(); as event) {
      <sym-manage-shell [labels]="active.labels() ?? defaults" [title]="event.name" [colours]="colours()" [readOnly]="readOnly()" [entries]="menu" [activeId]="activeId()" (navigate)="open($event)" (signOut)="signOut()" (showEvents)="toEvents()">
        <h1 data-testid="event-title">{{ event.name }}</h1>
        <router-outlet />
      </sym-manage-shell>
    } @else {
      <ion-content class="ion-padding">
        @switch (active.resolution()?.kind) {
          @case ('offline') { <p data-testid="offline" role="status">{{ defaults.t('shell.offline.title') }}</p> }
          @case ('error') { <p data-testid="error" role="alert">{{ defaults.t('shell.error.generic') }}</p> }
          @case ('notFound') { <sym-not-found [labels]="defaults" (back)="toEvents()" /> }
        }
      </ion-content>
    }
  `,
})
export class EventShellPage {
  protected readonly active = inject(ActiveEventStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly editing = inject(EditingStore);
  protected readonly defaults = DEFAULT_LABELS;
  protected readonly menu = MANAGE_MENU;

  /** The menu entry of the area that is open, from the address. */
  protected readonly activeId = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url), startWith(this.router.url), map(activeAreaId)),
    { initialValue: 'overview' },
  );

  protected readonly colours = computed(() => {
    const e = this.active.event();
    return e ? { primary: e.primaryColour, accent: e.accentColour } : null;
  });

  /** Viewers see a notice and no editing entry points. Display only: the database decides what a viewer may do. */
  protected readonly readOnly = computed(() => !this.editing.canEdit());

  /** Opens an area of this event, keeping `?org=` (it says which of two same-address events this is). */
  protected open(entry: MenuEntry): Promise<boolean> {
    return this.router.navigate([entry.path || '.'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    this.active.clear();
    await this.router.navigateByUrl('/sign-in');
  }

  protected toEvents(): Promise<boolean> {
    return this.router.navigateByUrl('/');
  }
}
