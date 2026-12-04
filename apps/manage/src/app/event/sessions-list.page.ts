import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { dayKeyInZone, formatInZone } from '@symposi/domain';
import type { Session } from '@symposi/data-access';
import { ConfirmDeleteComponent } from './editor-bits';
import { ScheduleGateComponent } from './status.component';
import { useScheduleEditor } from './common';

type Day = { key: string; label: string; sessions: Session[] };

/** Sessions grouped by the day they start on in the event's time zone, drafts included. Each links to its editor. */
@Component({
  selector: 'sym-sessions-list-page',
  imports: [RouterLink, IonButton, ScheduleGateComponent, ConfirmDeleteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ labels().t('manage.sessions.title') }}</h2>
    <p data-testid="time-zone">{{ labels().t('manage.sessions.time_zone', { timezone: timeZone() }) }}</p>
    @if (canEdit()) {
      <ion-button data-testid="new-session" routerLink="new" queryParamsHandling="preserve">{{ labels().t('manage.sessions.new') }}</ion-button>
    }
    <sym-schedule-gate>
      @if (store.sessions().length === 0) { <p data-testid="empty">{{ labels().t('manage.sessions.empty') }}</p> }
      @for (day of days(); track day.key) {
        <section data-testid="day">
          <h3 data-testid="day-title">{{ day.label }}</h3>
          <ul>
            @for (session of day.sessions; track session.id) {
              <li data-testid="session-row">
                <small data-testid="session-time">{{ time(session.startAt) }}–{{ time(session.endAt) }}</small>
                <a [routerLink]="[session.id]" queryParamsHandling="preserve" data-testid="session-title">{{ session.title }}</a>
                <small data-testid="session-state">{{ session.isPublished ? labels().t('manage.common.published') : labels().t('manage.common.draft') }}</small>
                @if (canEdit()) {
                  <ion-button size="small" fill="outline" data-testid="toggle-publish" [disabled]="store.busy()" (click)="store.setPublished('session', session.id, !session.isPublished)">
                    {{ session.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
                  </ion-button>
                  <ion-button size="small" fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(session.id)">{{ labels().t('manage.common.delete') }}</ion-button>
                  @if (confirming() === session.id) {
                    <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.common.delete_body')" [busy]="store.busy()" (confirmed)="remove(session.id)" (cancelled)="confirming.set(null)" />
                  }
                }
              </li>
            }
          </ul>
        </section>
      }
    </sym-schedule-gate>
  `,
})
export class SessionsListPage {
  private readonly editor = useScheduleEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly timeZone = this.editor.timeZone;
  protected readonly confirming = signal<string | null>(null);

  protected readonly days = computed<Day[]>(() => {
    const zone = this.timeZone();
    const days = new Map<string, Day>();
    for (const session of this.store.sessions()) {
      const key = dayKeyInZone(session.startAt, zone) ?? session.startAt.slice(0, 10);
      const day = days.get(key) ?? { key, label: formatInZone(session.startAt, zone, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), sessions: [] };
      day.sessions.push(session);
      days.set(key, day);
    }
    return [...days.values()];
  });

  protected time(iso: string): string {
    return formatInZone(iso, this.timeZone(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  protected async remove(id: string): Promise<void> {
    if ((await this.store.remove('session', id)).ok) this.confirming.set(null);
  }
}

