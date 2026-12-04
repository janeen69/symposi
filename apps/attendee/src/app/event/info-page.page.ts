import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore, MarkdownComponent } from '@symposi/angular-core';
import { ContentGateComponent } from './content-gate.component';
import { ContentStatusComponent } from './content-status.component';

/** One published information page: its title and its Markdown body (rendered from the typed tree, never as markup). */
@Component({
  selector: 'sym-info-page-page',
  imports: [RouterLink, ContentGateComponent, ContentStatusComponent, MarkdownComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sym-content-status />
    <sym-content-gate>
      @if (page(); as p) {
        <article data-testid="info-page">
          <h1>{{ p.title }}</h1>
          <sym-markdown [source]="p.bodyMd" />
        </article>
      } @else {
        <p data-testid="page-not-found">{{ labels().t('pages.not_found') }}</p>
      }
      <a [routerLink]="['..']" queryParamsHandling="preserve" data-testid="pages-back">{{ labels().t('pages.back') }}</a>
    </sym-content-gate>
  `,
})
export class InfoPagePage {
  protected readonly store = inject(EventContentStore);
  private readonly active = inject(ActiveEventStore);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
  /** Only a published page of the open event: an unknown, unpublished or other event's slug finds nothing. */
  protected readonly page = computed(() => this.store.pages().find((p) => p.slug === this.params().get('pageSlug')) ?? null);
}
