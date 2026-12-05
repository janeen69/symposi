import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveEventStore, DEFAULT_LABELS, MarkdownComponent, ScheduleStore } from '@symposi/angular-core';
import { formatInZone } from '@symposi/domain';
import { BookmarkButtonComponent } from './bookmark-button.component';
import { SessionFeedbackComponent } from './session-feedback.component';
import { SessionPollsComponent } from './session-polls.component';
import { ScheduleGateComponent, ScheduleStatusComponent } from './schedule-status.component';

/** One published session with its details and published speakers. Text is plain; abstract and biographies render from the Markdown tree. */
@Component({
  selector: 'sym-session-page',
  imports: [RouterLink, BookmarkButtonComponent, SessionFeedbackComponent, SessionPollsComponent, MarkdownComponent, ScheduleGateComponent, ScheduleStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-schedule-status />
    <sym-schedule-gate>
      @if (session(); as s) {
        <article data-testid="session">
          <h1>{{ s.title }}</h1>
          <p data-testid="session-when">{{ day() }}, {{ labels().t('schedule.session.time', { start: time(s.startAt), end: time(s.endAt) }) }}</p>
          <sym-bookmark-button [sessionId]="s.id" />
          <p data-testid="session-zone">{{ labels().t('schedule.time_zone', { timezone: timeZone() }) }}</p>
          <dl>
            @if (room(); as r) { <dt>{{ labels().t('schedule.session.room') }}</dt><dd data-testid="session-room">{{ r }}</dd> }
            @if (track(); as t) { <dt>{{ labels().t('schedule.session.track') }}</dt><dd data-testid="session-track">{{ t }}</dd> }
            @if (type(); as t) { <dt>{{ labels().t('schedule.session.type') }}</dt><dd data-testid="session-type">{{ t }}</dd> }
          </dl>
          @if (s.abstractMd) { <sym-markdown [source]="s.abstractMd" /> }
          @if (speakers().length > 0) {
            <h2>{{ labels().t('schedule.session.speakers') }}</h2>
            @for (sp of speakers(); track sp.id) {
              <section data-testid="speaker">
                <h3 data-testid="speaker-name">{{ sp.name }}</h3>
                @if (sp.jobTitle || sp.company) { <p data-testid="speaker-role">{{ [sp.jobTitle, sp.company].filter(present).join(', ') }}</p> }
                @if (sp.bioMd) { <sym-markdown [source]="sp.bioMd" /> }
              </section>
            }
          }
          <sym-session-polls [sessionId]="s.id" />
          <sym-session-feedback [session]="s" />
        </article>
      } @else {
        <p data-testid="session-not-found">{{ labels().t('schedule.session.not_found') }}</p>
      }
      <a [routerLink]="['..']" queryParamsHandling="preserve" data-testid="schedule-back">{{ labels().t('schedule.session.back') }}</a>
    </sym-schedule-gate>
  `,
})
export class SessionPage {
  protected readonly store = inject(ScheduleStore);
  private readonly active = inject(ActiveEventStore);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  protected readonly timeZone = computed(() => this.active.event()?.timezone ?? 'UTC');
  protected readonly present = (v: string | null): v is string => !!v;

  /** Only a published session of the open event: a draft, an unknown or another event's id finds nothing. */
  protected readonly session = computed(() => this.store.schedule().sessions.find((s) => s.id === this.params().get('sessionId') && s.isPublished) ?? null);
  protected readonly room = computed(() => this.store.schedule().rooms.find((r) => r.id === this.session()?.roomId)?.name ?? null);
  protected readonly track = computed(() => this.store.schedule().tracks.find((t) => t.id === this.session()?.trackId)?.name ?? null);
  protected readonly type = computed(() => this.store.schedule().sessionTypes.find((t) => t.id === this.session()?.sessionTypeId)?.name ?? null);
  /** The session's published speakers, in the order set. */
  protected readonly speakers = computed(() => {
    const { speakers, sessionSpeakers } = this.store.schedule();
    const id = this.session()?.id;
    return sessionSpeakers
      .filter((l) => l.sessionId === id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((l) => speakers.find((s) => s.id === l.speakerId))
      .filter((s): s is NonNullable<typeof s> => !!s && s.isPublished);
  });
  protected readonly day = computed(() => {
    const s = this.session();
    return s ? formatInZone(s.startAt, this.timeZone(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  });

  protected time(iso: string): string {
    return formatInZone(iso, this.timeZone(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
}
