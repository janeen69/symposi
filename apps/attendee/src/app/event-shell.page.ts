import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { ActiveEventStore, DEFAULT_LABELS, SessionStore } from '@symposi/angular-core';
import { AttendeeShellComponent, NotFoundComponent } from '@symposi/ui';

/**
 * One event inside the attendee shell. The resolver has already loaded exactly one event (and
 * emptied the previous one), so nothing of another event can show here. An unknown event and one
 * the person cannot read look the same.
 */
@Component({
  selector: 'sym-event-shell-page',
  imports: [IonContent, AttendeeShellComponent, NotFoundComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (active.event(); as event) {
      <sym-attendee-shell [labels]="active.labels() ?? defaults" [title]="event.name" [colours]="colours()" (signOut)="signOut()" (switchEvent)="switchEvent()">
        <h1 data-testid="event-title">{{ event.name }}</h1>
      </sym-attendee-shell>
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

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    this.active.clear();
    await this.router.navigateByUrl('/sign-in');
  }

  protected switchEvent(): Promise<boolean> {
    return this.router.navigateByUrl('/', { state: { switching: true } });
  }

  protected toEvents(): Promise<boolean> {
    return this.router.navigateByUrl('/');
  }
}
