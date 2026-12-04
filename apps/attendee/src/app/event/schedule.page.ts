import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActiveEventStore, BookmarkStore, DEFAULT_LABELS, ScheduleStore } from '@symposi/angular-core';
import { dayKeyInZone, formatInZone } from '@symposi/domain';
import type { Session } from '@symposi/data-access';
import { BookmarkButtonComponent } from './bookmark-button.component';
import { ScheduleGateComponent, ScheduleStatusComponent } from './schedule-status.component';

type Day = { key: string; label: string; sessions: Session[] };

/** Published sessions of one event, one day at a time, in the event's time zone, with an optional track filter. Everything shown is plain text. */
@Component({
  selector: 'sym-schedule-page',
  imports: [RouterLink, BookmarkButtonComponent, ScheduleGateComponent, ScheduleStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.days { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; } .days button { font: inherit; padding: 6px 12px; } .days button[aria-pressed='true'] { font-weight: 700; } ul { list-style: none; padding: 0; } li { margin-bottom: 12px; }`,
  template: `
    <h1>{{ labels().t('schedule.title') }}</h1>
    <sym-schedule-status />
    <sym-schedule-gate>
      <p data-testid="time-zone">{{ labels().t('schedule.time_zone', { timezone: timeZone() }) }}</p>
      <button type="button" data-testid="mine-filter" [attr.aria-pressed]="mine()" (click)="mine.set(!mine())">{{ labels().t('schedule.mine') }}</button>
      @if (days().length === 0) {
        <p data-testid="schedule-empty">{{ mine() ? labels().t('schedule.mine_empty') : labels().t('schedule.empty_state') }}</p>
      } @else {
        @if (days().length > 1) {
          <div class="days" role="group" [attr.aria-label]="labels().t('schedule.days')">
            @for (d of days(); track d.key) {
              <button type="button" data-testid="day-button" [attr.aria-pressed]="d.key === current()?.key" (click)="chosenDay.set(d.key)">{{ d.label }}</button>
            }
          </div>
        }
        @if (tracks().length > 0) {
          <label for="track-filter">{{ labels().t('schedule.track_filter') }}</label>
          <select id="track-filter" data-testid="track-filter" (change)="track.set($any($event.target).value)">
            <option value="" [selected]="track() === ''">{{ labels().t('schedule.all_tracks') }}</option>
            @for (t of tracks(); track t.id) { <option [value]="t.id" [selected]="track() === t.id">{{ t.name }}</option> }
          </select>
        }
        @if (shown().length === 0) {
          <p data-testid="day-empty">{{ labels().t('schedule.day_empty') }}</p>
        }
        <ul>
          @for (s of shown(); track s.id) {
            <li data-testid="session">
              <small data-testid="session-time">{{ labels().t('schedule.session.time', { start: time(s.startAt), end: time(s.endAt) }) }}</small>
              <a [routerLink]="[s.id]" queryParamsHandling="preserve" data-testid="session-title">{{ s.title }}</a>
              @if (details(s); as d) { <small data-testid="session-details">{{ d }}</small> }
              <sym-bookmark-button [sessionId]="s.id" />
            </li>
          }
        </ul>
      }
    </sym-schedule-gate>
  `,
})
export class SchedulePage {
  protected readonly store = inject(ScheduleStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  protected readonly timeZone = computed(() => this.active.event()?.timezone ?? 'UTC');
  protected readonly chosenDay = signal<string | null>(null);
  protected readonly track = signal('');
  protected readonly mine = signal(false);
  private readonly bookmarks = inject(BookmarkStore);

  /** Only published sessions (the database already hides drafts from attendees; this keeps the screen right for anyone who can read them). */
  private readonly published = computed(() =>
    [...this.store.schedule().sessions.filter((s) => s.isPublished && (!this.mine() || this.bookmarks.ids().has(s.id)))].sort((a, b) => a.startAt.localeCompare(b.startAt) || a.endAt.localeCompare(b.endAt) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)));

  protected readonly days = computed<Day[]>(() => {
    const zone = this.timeZone();
    const days = new Map<string, Day>();
    for (const s of this.published()) {
      const key = dayKeyInZone(s.startAt, zone) ?? s.startAt.slice(0, 10);
      const day = days.get(key) ?? { key, label: formatInZone(s.startAt, zone, { weekday: 'short', day: 'numeric', month: 'short' }), sessions: [] };
      day.sessions.push(s);
      days.set(key, day);
    }
    return [...days.values()];
  });

  /** The chosen day; otherwise today's when the event is running, otherwise the first day with sessions. */
  protected readonly current = computed<Day | null>(() => {
    const days = this.days();
    const today = dayKeyInZone(new Date().toISOString(), this.timeZone());
    return days.find((d) => d.key === this.chosenDay()) ?? days.find((d) => d.key === today) ?? days[0] ?? null;
  });

  /** Tracks that have a published session. */
  protected readonly tracks = computed(() => {
    const used = new Set(this.published().map((s) => s.trackId));
    return this.store.schedule().tracks.filter((t) => used.has(t.id)).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  });

  protected readonly shown = computed(() => (this.current()?.sessions ?? []).filter((s) => !this.track() || s.trackId === this.track()));

  protected time(iso: string): string {
    return formatInZone(iso, this.timeZone(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  /** Room, track and type, when set, as one line of text. */
  protected details(s: Session): string {
    const { rooms, tracks, sessionTypes } = this.store.schedule();
    return [rooms.find((r) => r.id === s.roomId)?.name, tracks.find((t) => t.id === s.trackId)?.name, sessionTypes.find((t) => t.id === s.sessionTypeId)?.name].filter(Boolean).join(' · ');
  }
}
