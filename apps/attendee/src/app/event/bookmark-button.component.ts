import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ActiveEventStore, BookmarkStore, DEFAULT_LABELS } from '@symposi/angular-core';

/** Adds a session to, or removes it from, the person's own schedule. The new state shows at once, online or not. */
@Component({
  selector: 'sym-bookmark-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" data-testid="bookmark" [attr.aria-pressed]="on()" (click)="bookmarks.toggle(sessionId())">{{ on() ? labels().t('schedule.bookmark.remove') : labels().t('schedule.bookmark.add') }}</button>
    @if (bookmarks.isPending(sessionId())) { <small data-testid="bookmark-pending" role="status">{{ labels().t('schedule.bookmark.pending') }}</small> }
  `,
})
export class BookmarkButtonComponent {
  readonly sessionId = input.required<string>();
  protected readonly bookmarks = inject(BookmarkStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  protected readonly on = computed(() => this.bookmarks.ids().has(this.sessionId()));
}
