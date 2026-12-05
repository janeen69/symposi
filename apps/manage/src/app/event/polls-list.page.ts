import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { POLL_STATUSES, formatInZone, pollOpensAt, type LabelKey, type PollStatus } from '@symposi/domain';
import type { Poll } from '@symposi/data-access';
import { PollGateComponent } from './status.component';
import { usePollEditor } from './common';

export const POLL_STATUS_LABEL: Record<PollStatus, LabelKey> = {
  draft: 'polls.manage.status.draft',
  published: 'polls.manage.status.published',
  ended: 'polls.manage.status.ended',
  archived: 'polls.manage.status.archived',
};

/** Every poll of the event in every state, with a filter by state. Each links to its editor. */
@Component({
  selector: 'sym-polls-list-page',
  imports: [RouterLink, IonButton, PollGateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ labels().t('polls.manage.title') }}</h2>
    <p>{{ labels().t('polls.manage.intro') }}</p>
    @if (canEdit()) {
      <ion-button data-testid="new-poll" routerLink="new" queryParamsHandling="preserve">{{ labels().t('polls.manage.new') }}</ion-button>
    }
    <sym-poll-gate>
      <label for="poll-filter">{{ labels().t('polls.manage.filter_label') }}</label>
      <select id="poll-filter" data-testid="state-filter" (change)="filter.set($any($event.target).value)">
        <option value="all" [selected]="filter() === 'all'">{{ labels().t('polls.manage.filter_all') }}</option>
        @for (s of statuses; track s) { <option [value]="s" [selected]="filter() === s">{{ labels().t(statusLabel[s]) }}</option> }
      </select>
      @if (shown().length === 0) { <p data-testid="empty">{{ labels().t('polls.manage.none') }}</p> }
      <ul>
        @for (p of shown(); track p.id) {
          <li data-testid="poll-row">
            <a [routerLink]="[p.id]" queryParamsHandling="preserve" data-testid="poll-question">{{ p.question }}</a>
            <small data-testid="poll-status">{{ labels().t(statusLabel[p.status]) }}</small>
            <small data-testid="poll-times">{{ times(p) }}</small>
          </li>
        }
      </ul>
    </sym-poll-gate>
  `,
})
export class PollsListPage {
  private readonly editor = usePollEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly statuses = POLL_STATUSES;
  protected readonly statusLabel = POLL_STATUS_LABEL;
  protected readonly filter = signal<PollStatus | 'all'>('all');
  protected readonly shown = computed(() => this.store.inState(this.filter()));

  /** Start and end in the event's zone, when set. */
  protected times(p: Poll): string {
    const zone = this.editor.timeZone();
    const fmt = (iso: string) => formatInZone(iso, zone, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const opens = pollOpensAt(p);
    return [opens === null ? '' : fmt(new Date(opens).toISOString()), p.endAt ? `– ${fmt(p.endAt)}` : ''].filter(Boolean).join(' ');
  }
}
