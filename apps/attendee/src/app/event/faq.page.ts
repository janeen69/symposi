import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore, MarkdownComponent } from '@symposi/angular-core';
import { ContentGateComponent } from './content-gate.component';
import { ContentStatusComponent } from './content-status.component';

/** The FAQ: published groups that have published questions, each question opening to its Markdown answer. */
@Component({
  selector: 'sym-faq-page',
  imports: [ContentGateComponent, ContentStatusComponent, MarkdownComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `details { border-bottom: 1px solid var(--ion-color-step-150, #d9d9d9); padding: 8px 0; } summary { cursor: pointer; font-weight: 600; }`,
  template: `
    <h1>{{ labels().t('faq.title') }}</h1>
    <sym-content-status />
    <sym-content-gate>
      @if (store.faq().length === 0) {
        <p data-testid="faq-empty">{{ labels().t('faq.empty_state') }}</p>
      }
      @for (group of store.faq(); track group.group.id) {
        <section data-testid="faq-group">
          <h2>{{ group.group.title }}</h2>
          @for (entry of group.entries; track entry.id) {
            <details data-testid="faq-entry">
              <summary>{{ entry.question }}</summary>
              <sym-markdown [source]="entry.answerMd" />
            </details>
          }
        </section>
      }
    </sym-content-gate>
  `,
})
export class FaqPage {
  protected readonly store = inject(EventContentStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}
