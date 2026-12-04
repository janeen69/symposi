import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EditorGateComponent } from './status.component';
import { useEditor } from './common';

type Summary = { id: string; labelKey: string; path: string; total: number; published: number };

/** A short summary of each area (how many are published) with a link to it. */
@Component({
  selector: 'sym-overview-page',
  imports: [RouterLink, EditorGateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ labels().t('manage.overview.title') }}</h2>
    <sym-editor-gate>
      <ul data-testid="overview">
        @for (s of summary(); track s.id) {
          <li [attr.data-testid]="'overview-' + s.id">
            <a [routerLink]="s.path" queryParamsHandling="preserve">{{ labels().t(s.labelKey) }}</a>
            — {{ labels().t('manage.overview.published_of', { published: s.published, total: s.total }) }}
          </li>
        }
        <li data-testid="overview-wording"><a routerLink="wording" queryParamsHandling="preserve">{{ labels().t('manage.nav.wording') }}</a></li>
      </ul>
    </sym-editor-gate>
  `,
})
export class OverviewPage {
  private readonly editor = useEditor();
  protected readonly labels = this.editor.labels;
  protected readonly summary = computed<Summary[]>(() => {
    const s = this.editor.store;
    const count = (rows: { isPublished: boolean }[]) => ({ total: rows.length, published: rows.filter((r) => r.isPublished).length });
    return [
      { id: 'pages', labelKey: 'manage.nav.pages', path: 'pages', ...count(s.pages()) },
      { id: 'faq', labelKey: 'manage.nav.faq', path: 'faq', ...count(s.groups()) },
      { id: 'venues', labelKey: 'manage.nav.venues', path: 'venues', ...count(s.venues()) },
    ];
  });
}
