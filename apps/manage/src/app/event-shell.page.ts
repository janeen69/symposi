import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { ActiveEventStore, DEFAULT_LABELS, SessionStore } from '@symposi/angular-core';
import { ManageShellComponent, NotFoundComponent } from '@symposi/ui';

/** One event inside the manage shell: split pane with a side menu from 1024px. */
@Component({
  selector: 'sym-event-shell-page',
  imports: [IonContent, ManageShellComponent, NotFoundComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active.event(); as event) {
      <sym-manage-shell [labels]="active.labels() ?? defaults" [title]="event.name" [colours]="colours()" [readOnly]="readOnly()" (signOut)="signOut()" (showEvents)="toEvents()">
        <h1 data-testid="event-title">{{ event.name }}</h1>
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
  protected readonly defaults = DEFAULT_LABELS;

  protected readonly colours = computed(() => {
    const e = this.active.event();
    return e ? { primary: e.primaryColour, accent: e.accentColour } : null;
  });

  /** Viewers see a notice and no editing entry points. Display only: the database decides what a viewer may do. */
  protected readonly readOnly = computed(() => {
    const roles = this.session.memberships().find((m) => m.eventId === this.active.event()?.id)?.roles ?? [];
    return roles.includes('organiser_viewer') && !roles.includes('organiser_editor') && !roles.includes('organiser_owner');
  });

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    this.active.clear();
    await this.router.navigateByUrl('/sign-in');
  }

  protected toEvents(): Promise<boolean> {
    return this.router.navigateByUrl('/');
  }
}
