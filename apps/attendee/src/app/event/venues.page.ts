import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActiveEventStore, DEFAULT_LABELS, EventContentStore, MarkdownComponent } from '@symposi/angular-core';
import { ContentGateComponent } from './content-gate.component';
import { ContentStatusComponent } from './content-status.component';

/** The published venues. Name and address are plain text (line breaks kept, never markup); notes are Markdown. */
@Component({
  selector: 'sym-venues-page',
  imports: [ContentGateComponent, ContentStatusComponent, MarkdownComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.address { white-space: pre-line; margin: 0 0 8px; }`,
  template: `
    <h1>{{ labels().t('venues.title') }}</h1>
    <sym-content-status />
    <sym-content-gate>
      @if (store.venues().length === 0) {
        <p data-testid="venues-empty">{{ labels().t('venues.empty_state') }}</p>
      }
      @for (venue of store.venues(); track venue.id) {
        <section data-testid="venue">
          <h2>{{ venue.name }}</h2>
          @if (venue.address) {
            <h3>{{ labels().t('venues.address_heading') }}</h3>
            <p class="address" data-testid="venue-address">{{ venue.address }}</p>
          }
          @if (venue.notesMd) { <sym-markdown [source]="venue.notesMd" /> }
        </section>
      }
    </sym-content-gate>
  `,
})
export class VenuesPage {
  protected readonly store = inject(EventContentStore);
  private readonly active = inject(ActiveEventStore);
  protected readonly labels = computed(() => this.active.labels() ?? DEFAULT_LABELS);
}
