import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular';
import { ConfirmDeleteComponent, MoveButtonsComponent, moved } from './editor-bits';
import { EditorGateComponent } from './status.component';
import { useEditor } from './common';

/** Information pages: the list with publish, order and delete; each links to its editor. */
@Component({
  selector: 'sym-pages-list-page',
  imports: [RouterLink, IonButton, EditorGateComponent, ConfirmDeleteComponent, MoveButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ labels().t('manage.pages.title') }}</h2>
    @if (canEdit()) {
      <ion-button data-testid="new-page" routerLink="new" queryParamsHandling="preserve">{{ labels().t('manage.pages.new') }}</ion-button>
    }
    <sym-editor-gate>
      @if (store.pages().length === 0) {
        <p data-testid="empty">{{ labels().t('manage.pages.empty') }}</p>
      }
      <ul>
        @for (page of store.pages(); track page.id; let i = $index; let first = $first; let last = $last) {
          <li data-testid="page-row">
            <a [routerLink]="[page.id]" queryParamsHandling="preserve" data-testid="page-title">{{ page.title }}</a>
            <small data-testid="page-state">{{ page.isPublished ? labels().t('manage.common.published') : labels().t('manage.common.draft') }}</small>
            <code>{{ page.slug }}</code>
            @if (canEdit()) {
              <ion-button size="small" fill="outline" data-testid="toggle-publish" [disabled]="store.busy()" (click)="store.setPublished('info_page', page.id, !page.isPublished)">
                {{ page.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
              </ion-button>
              <sym-move-buttons [labels]="labels()" [first]="first" [last]="last" [disabled]="store.busy()" (up)="move(i, -1)" (down)="move(i, 1)" />
              <ion-button size="small" fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(page.id)">{{ labels().t('manage.common.delete') }}</ion-button>
              @if (confirming() === page.id) {
                <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.common.delete_body')" [busy]="store.busy()" (confirmed)="remove(page.id)" (cancelled)="confirming.set(null)" />
              }
            }
          </li>
        }
      </ul>
    </sym-editor-gate>
  `,
})
export class PagesListPage {
  private readonly editor = useEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly confirming = signal<string | null>(null);

  protected move(index: number, by: -1 | 1): void {
    const ids = moved(this.store.pages().map((p) => p.id), index, by);
    if (ids) void this.store.reorder('info_page', ids);
  }

  protected async remove(id: string): Promise<void> {
    const res = await this.store.remove('info_page', id);
    if (res.ok) this.confirming.set(null);
  }
}
