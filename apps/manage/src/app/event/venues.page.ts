import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { IonButton } from '@ionic/angular';
import { MarkdownComponent } from '@symposi/angular-core';
import { CONTENT_LIMITS, validateContentFields, type LabelKey } from '@symposi/domain';
import { characters, ConfirmDeleteComponent, MoveButtonsComponent, moved, problemKey } from './editor-bits';
import { EditorGateComponent } from './status.component';
import { useEditor } from './common';

type Form = { id: string | null; name: string; address: string; notesMd: string };

/** Venues: list with the form above it. The address is plain text (shown with its line breaks); notes are Markdown. */
@Component({
  selector: 'sym-venues-edit-page',
  imports: [IonButton, MarkdownComponent, EditorGateComponent, ConfirmDeleteComponent, MoveButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input, textarea { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } textarea { min-height: 6em; } .address { white-space: pre-line; }`,
  template: `
    <h2>{{ labels().t('manage.venues.title') }}</h2>
    @if (canEdit()) {
      <ion-button data-testid="new-venue" [disabled]="store.busy()" (click)="start({ id: null, name: '', address: '', notesMd: '' })">{{ labels().t('manage.venues.new') }}</ion-button>
    }
    <sym-editor-gate>
      @if (form(); as f) {
        <form data-testid="venue-form" (submit)="$event.preventDefault(); save()">
          <label for="v-name">{{ labels().t('manage.venues.field_name') }}</label>
          <input id="v-name" data-testid="field-name" [value]="f.name" (input)="patch({ name: $any($event.target).value })" />
          <label for="v-address">{{ labels().t('manage.venues.field_address') }}</label>
          <textarea id="v-address" data-testid="field-address" [value]="f.address" (input)="patch({ address: $any($event.target).value })"></textarea>
          <label for="v-notes">{{ labels().t('manage.venues.field_notes') }}</label>
          <textarea id="v-notes" data-testid="field-notes" [value]="f.notesMd" (input)="patch({ notesMd: $any($event.target).value })"></textarea>
          <small data-testid="notes-count">{{ characters(f.notesMd) }}</small>
          <article data-testid="preview"><sym-markdown [source]="f.notesMd" /></article>
          @if (problem(); as p) { <p data-testid="form-error" role="alert">{{ labels().t(p) }}</p> }
          <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          <ion-button fill="outline" data-testid="cancel" (click)="form.set(null)">{{ labels().t('manage.common.cancel') }}</ion-button>
        </form>
      }
      @if (store.venues().length === 0) {
        <p data-testid="empty">{{ labels().t('manage.venues.empty') }}</p>
      }
      <ul>
        @for (venue of store.venues(); track venue.id; let i = $index; let first = $first; let last = $last) {
          <li data-testid="venue-row">
            <strong data-testid="venue-name">{{ venue.name }}</strong>
            <small data-testid="venue-state">{{ venue.isPublished ? labels().t('manage.common.published') : labels().t('manage.common.draft') }}</small>
            @if (venue.address) { <p class="address" data-testid="venue-address">{{ venue.address }}</p> }
            @if (venue.notesMd) { <sym-markdown [source]="venue.notesMd" /> }
            @if (canEdit()) {
              <ion-button size="small" fill="outline" data-testid="edit" [disabled]="store.busy()" (click)="start({ id: venue.id, name: venue.name, address: venue.address ?? '', notesMd: venue.notesMd ?? '' })">{{ labels().t('manage.common.edit') }}</ion-button>
              <ion-button size="small" fill="outline" data-testid="toggle-publish" [disabled]="store.busy()" (click)="store.setPublished('venue', venue.id, !venue.isPublished)">
                {{ venue.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
              </ion-button>
              <sym-move-buttons [labels]="labels()" [first]="first" [last]="last" [disabled]="store.busy()" (up)="move(i, -1)" (down)="move(i, 1)" />
              <ion-button size="small" fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(venue.id)">{{ labels().t('manage.common.delete') }}</ion-button>
              @if (confirming() === venue.id) {
                <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.common.delete_body')" [busy]="store.busy()" (confirmed)="remove(venue.id)" (cancelled)="confirming.set(null)" />
              }
            }
          </li>
        }
      </ul>
    </sym-editor-gate>
  `,
})
export class VenuesEditPage {
  private readonly editor = useEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly form = signal<Form | null>(null);
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly confirming = signal<string | null>(null);

  protected characters(value: string): string {
    return characters(this.labels(), value, CONTENT_LIMITS.venueNotes);
  }

  protected start(f: Form): void {
    this.problem.set(null);
    this.form.set(f);
  }

  protected patch(change: Partial<Form>): void {
    this.form.update((f) => (f ? { ...f, ...change } : f));
  }

  protected async save(): Promise<void> {
    const f = this.form();
    if (!f) return;
    // Empty optional fields are stored as null, not as an empty string.
    const fields = { name: f.name, address: f.address.trim() === '' ? null : f.address, notesMd: f.notesMd.trim() === '' ? null : f.notesMd };
    const check = validateContentFields('venue', fields);
    if (!check.ok) {
      this.problem.set(problemKey(check.reason));
      return;
    }
    this.problem.set(null);
    const res = f.id ? await this.store.updateVenue(f.id, fields) : await this.store.createVenue(fields);
    if (res.ok) this.form.set(null);
  }

  protected move(index: number, by: -1 | 1): void {
    const ids = moved(this.store.venues().map((v) => v.id), index, by);
    if (ids) void this.store.reorder('venue', ids);
  }

  protected async remove(id: string): Promise<void> {
    if ((await this.store.remove('venue', id)).ok) this.confirming.set(null);
  }
}
