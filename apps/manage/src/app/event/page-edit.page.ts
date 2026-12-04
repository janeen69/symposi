import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { MarkdownComponent } from '@symposi/angular-core';
import { CONTENT_LIMITS, validateContentFields, type LabelKey } from '@symposi/domain';
import { characters, problemKey } from './editor-bits';
import { EditorGateComponent } from './status.component';
import { useEditor } from './common';

/**
 * Creates (`pages/new`) or edits (`pages/:id`) an information page. The typed text stays in the form when a
 * save fails; the preview renders the Markdown with the same renderer attendees get.
 */
@Component({
  selector: 'sym-page-edit-page',
  imports: [IonButton, MarkdownComponent, EditorGateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input, textarea { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } textarea { min-height: 12em; }`,
  template: `
    <h2>{{ id() ? labels().t('manage.common.edit') : labels().t('manage.pages.new') }}</h2>
    <sym-editor-gate>
      @if (id() && !existing()) {
        <p data-testid="not-found">{{ labels().t('pages.not_found') }}</p>
      } @else {
        <form (submit)="$event.preventDefault(); save()" data-testid="page-form">
          <label for="page-title">{{ labels().t('manage.pages.field_title') }}</label>
          <input id="page-title" data-testid="field-title" [value]="title()" [disabled]="!canEdit()" (input)="title.set($any($event.target).value)" />
          @if (problems()['title']; as key) { <p data-testid="error-title" role="alert">{{ labels().t(key) }}</p> }

          <label for="page-slug">{{ labels().t('manage.pages.field_slug') }}</label>
          <input id="page-slug" data-testid="field-slug" [value]="slug()" [disabled]="!canEdit()" (input)="slug.set($any($event.target).value)" />
          <small>{{ labels().t('manage.pages.slug_hint') }}</small>
          @if (problems()['slug']; as key) { <p data-testid="error-slug" role="alert">{{ labels().t(key) }}</p> }

          <label for="page-body">{{ labels().t('manage.pages.field_body') }}</label>
          <textarea id="page-body" data-testid="field-body" [value]="body()" [disabled]="!canEdit()" (input)="body.set($any($event.target).value)"></textarea>
          <small data-testid="body-count">{{ count() }}</small>
          @if (problems()['bodyMd']; as key) { <p data-testid="error-body" role="alert">{{ labels().t(key) }}</p> }

          @if (canEdit()) {
            <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          }
          <ion-button fill="outline" data-testid="back" (click)="back()">{{ labels().t('manage.common.back') }}</ion-button>
          @if (saved()) { <p data-testid="saved" role="status">{{ labels().t('manage.common.saved') }}</p> }
        </form>
        <h3>{{ labels().t('manage.common.preview') }}</h3>
        <article data-testid="preview"><sym-markdown [source]="body()" /></article>
      }
    </sym-editor-gate>
  `,
})
export class PageEditPage {
  private readonly editor = useEditor();
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;

  protected readonly id = signal<string | null>(this.route.snapshot.paramMap.get('id'));
  protected readonly existing = computed(() => this.store.pages().find((p) => p.id === this.id()) ?? null);
  protected readonly title = signal('');
  protected readonly slug = signal('');
  protected readonly body = signal('');
  protected readonly problems = signal<Record<string, LabelKey>>({});
  protected readonly saved = signal(false);
  protected readonly count = computed(() => characters(this.labels(), this.body(), CONTENT_LIMITS.pageBody));
  private loaded = false;

  constructor() {
    // Fill the form once, from the row when it arrives; later re-reads (after a save) must not overwrite what is typed.
    effect(() => {
      const row = this.existing();
      untracked(() => {
        if (!row || this.loaded) return;
        this.loaded = true;
        this.title.set(row.title);
        this.slug.set(row.slug);
        this.body.set(row.bodyMd);
      });
    });
  }

  protected async save(): Promise<void> {
    this.saved.set(false);
    const fields = { title: this.title(), slug: this.slug(), bodyMd: this.body() };
    const check = validateContentFields('info_page', fields);
    if (!check.ok) {
      this.problems.set({ [check.field]: problemKey(check.reason) });
      return;
    }
    this.problems.set({});
    const id = this.id();
    const res = id ? await this.store.updatePage(id, fields) : await this.store.createPage(fields);
    if (!res.ok) return; // the store shows the reason; the text stays
    // A new page goes back to the list, where the new row shows; an edited one stays, with a confirmation.
    if (!id) await this.back();
    else this.saved.set(true);
  }

  protected back(): Promise<boolean> {
    return this.router.navigate(['..'], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }
}
