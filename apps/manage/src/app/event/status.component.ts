import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActiveEventStore, ContentEditorStore, DEFAULT_LABELS, PollEditorStore, ScheduleEditorStore } from '@symposi/angular-core';

/** Loading, offline and error notices for an editor screen, and the last failed write. Wraps the screen's content. */
@Component({
  selector: 'sym-editor-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.error(); as key) {
      <p data-testid="editor-error" role="alert">{{ labels().t(key) }}</p>
    }
    @switch (store.state()) {
      @case ('loading') { <p data-testid="loading" role="status">{{ labels().t('shell.loading') }}</p> }
      @case ('offline') { <p data-testid="offline" role="status">{{ labels().t('shell.offline.title') }}</p> }
      @case ('error') { <p data-testid="load-error" role="alert">{{ labels().t('shell.error.generic') }}</p> }
      @default { <ng-content /> }
    }
  `,
})
export class EditorGateComponent {
  protected readonly store = inject(ContentEditorStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}

/** The same notices for the schedule screens, which read through `ScheduleEditorStore`. */
@Component({
  selector: 'sym-schedule-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.error(); as key) {
      <p data-testid="editor-error" role="alert">{{ labels().t(key) }}</p>
    }
    @switch (store.state()) {
      @case ('loading') { <p data-testid="loading" role="status">{{ labels().t('shell.loading') }}</p> }
      @case ('offline') { <p data-testid="offline" role="status">{{ labels().t('shell.offline.title') }}</p> }
      @case ('error') { <p data-testid="load-error" role="alert">{{ labels().t('shell.error.generic') }}</p> }
      @default { <ng-content /> }
    }
  `,
})
export class ScheduleGateComponent {
  protected readonly store = inject(ScheduleEditorStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}

/** The same notices for the polls screens, which read through `PollEditorStore`. */
@Component({
  selector: 'sym-poll-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.error(); as key) {
      <p data-testid="editor-error" role="alert">{{ labels().t(key) }}</p>
    }
    @switch (store.state()) {
      @case ('loading') { <p data-testid="loading" role="status">{{ labels().t('shell.loading') }}</p> }
      @case ('offline') { <p data-testid="offline" role="status">{{ labels().t('shell.offline.title') }}</p> }
      @case ('error') { <p data-testid="load-error" role="alert">{{ labels().t('polls.manage.error.load') }}</p> }
      @default { <ng-content /> }
    }
  `,
})
export class PollGateComponent {
  protected readonly store = inject(PollEditorStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}
