import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { IonButton } from '@ionic/angular';
import { MarkdownComponent } from '@symposi/angular-core';
import { CONTENT_LIMITS, validateContentFields, type ContentKind, type LabelKey } from '@symposi/domain';
import { characters, ConfirmDeleteComponent, MoveButtonsComponent, moved, problemKey } from './editor-bits';
import { EditorGateComponent } from './status.component';
import { useEditor } from './common';

type Form =
  | { kind: 'group'; id: string | null; title: string }
  | { kind: 'entry'; id: string | null; groupId: string; question: string; answerMd: string };

/** The FAQ: groups as sections, questions inside, with every group and question control on one screen. */
@Component({
  selector: 'sym-faq-edit-page',
  imports: [IonButton, MarkdownComponent, EditorGateComponent, ConfirmDeleteComponent, MoveButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input, textarea, select { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } textarea { min-height: 8em; } section { margin: 16px 0; }`,
  template: `
    <h2>{{ labels().t('manage.faq.title') }}</h2>
    @if (canEdit()) {
      <ion-button data-testid="new-group" [disabled]="store.busy()" (click)="newGroup()">{{ labels().t('manage.faq.new_group') }}</ion-button>
    }
    <sym-editor-gate>
      @if (form(); as f) {
        <form data-testid="faq-form" (submit)="$event.preventDefault(); save()">
          @if (f.kind === 'group') {
            <label for="g-title">{{ labels().t('manage.faq.field_group_title') }}</label>
            <input id="g-title" data-testid="field-group-title" [value]="f.title" (input)="patch({ title: $any($event.target).value })" />
          } @else {
            <label for="e-group">{{ labels().t('manage.faq.field_group') }}</label>
            <select id="e-group" data-testid="field-group" (change)="patch({ groupId: $any($event.target).value })">
              @for (g of store.groups(); track g.id) {
                <option [value]="g.id" [selected]="g.id === f.groupId">{{ g.title }}</option>
              }
            </select>
            <label for="e-q">{{ labels().t('manage.faq.field_question') }}</label>
            <input id="e-q" data-testid="field-question" [value]="f.question" (input)="patch({ question: $any($event.target).value })" />
            <label for="e-a">{{ labels().t('manage.faq.field_answer') }}</label>
            <textarea id="e-a" data-testid="field-answer" [value]="f.answerMd" (input)="patch({ answerMd: $any($event.target).value })"></textarea>
            <small data-testid="answer-count">{{ characters(f.answerMd) }}</small>
            <article data-testid="preview"><sym-markdown [source]="f.answerMd" /></article>
          }
          @if (problem(); as key) { <p data-testid="form-error" role="alert">{{ labels().t(key) }}</p> }
          <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          <ion-button fill="outline" data-testid="cancel" (click)="form.set(null)">{{ labels().t('manage.common.cancel') }}</ion-button>
        </form>
      }

      @if (store.groups().length === 0) {
        <p data-testid="empty">{{ labels().t('manage.faq.empty') }}</p>
      }
      @for (group of store.groups(); track group.id; let gi = $index; let gfirst = $first; let glast = $last) {
        <section data-testid="faq-group">
          <h3>
            <span data-testid="group-title">{{ group.title }}</span>
            <small data-testid="group-state">{{ group.isPublished ? labels().t('manage.common.published') : labels().t('manage.common.draft') }}</small>
          </h3>
          @if (canEdit()) {
            <ion-button size="small" fill="outline" data-testid="group-edit" [disabled]="store.busy()" (click)="form.set({ kind: 'group', id: group.id, title: group.title })">{{ labels().t('manage.common.edit') }}</ion-button>
            <ion-button size="small" fill="outline" data-testid="group-publish" [disabled]="store.busy()" (click)="store.setPublished('faq_group', group.id, !group.isPublished)">
              {{ group.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
            </ion-button>
            <sym-move-buttons [labels]="labels()" [first]="gfirst" [last]="glast" [disabled]="store.busy()" (up)="moveGroup(gi, -1)" (down)="moveGroup(gi, 1)" />
            <ion-button size="small" fill="clear" color="danger" data-testid="group-delete" [disabled]="store.busy()" (click)="confirming.set('g:' + group.id)">{{ labels().t('manage.common.delete') }}</ion-button>
            <ion-button size="small" data-testid="new-entry" [disabled]="store.busy()" (click)="newEntry(group.id)">{{ labels().t('manage.faq.new_entry') }}</ion-button>
            @if (confirming() === 'g:' + group.id) {
              <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.faq.delete_group_body', { count: store.entriesOf(group.id).length })" [busy]="store.busy()" (confirmed)="removeGroup(group.id)" (cancelled)="confirming.set(null)" />
            }
          }
          @if (store.entriesOf(group.id).length === 0) {
            <p data-testid="group-empty">{{ labels().t('manage.faq.group_empty') }}</p>
          }
          <ul>
            @for (entry of store.entriesOf(group.id); track entry.id; let ei = $index; let efirst = $first; let elast = $last) {
              <li data-testid="faq-entry">
                <strong data-testid="entry-question">{{ entry.question }}</strong>
                <small data-testid="entry-state">{{ entry.isPublished ? labels().t('manage.common.published') : labels().t('manage.common.draft') }}</small>
                @if (entry.isPublished && !group.isPublished) {
                  <p data-testid="group-hidden" role="note">{{ labels().t('faq.manage.group_hidden') }}</p>
                }
                <sym-markdown [source]="entry.answerMd" />
                @if (canEdit()) {
                  <ion-button size="small" fill="outline" data-testid="entry-edit" [disabled]="store.busy()" (click)="form.set({ kind: 'entry', id: entry.id, groupId: entry.groupId, question: entry.question, answerMd: entry.answerMd })">{{ labels().t('manage.common.edit') }}</ion-button>
                  <ion-button size="small" fill="outline" data-testid="entry-publish" [disabled]="store.busy()" (click)="store.setPublished('faq_entry', entry.id, !entry.isPublished)">
                    {{ entry.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
                  </ion-button>
                  <sym-move-buttons [labels]="labels()" [first]="efirst" [last]="elast" [disabled]="store.busy()" (up)="moveEntry(group.id, ei, -1)" (down)="moveEntry(group.id, ei, 1)" />
                  <ion-button size="small" fill="clear" color="danger" data-testid="entry-delete" [disabled]="store.busy()" (click)="confirming.set('e:' + entry.id)">{{ labels().t('manage.common.delete') }}</ion-button>
                  @if (confirming() === 'e:' + entry.id) {
                    <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.common.delete_body')" [busy]="store.busy()" (confirmed)="removeEntry(entry.id)" (cancelled)="confirming.set(null)" />
                  }
                }
              </li>
            }
          </ul>
        </section>
      }
    </sym-editor-gate>
  `,
})
export class FaqEditPage {
  private readonly editor = useEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly form = signal<Form | null>(null);
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly confirming = signal<string | null>(null);

  protected characters(value: string): string {
    return characters(this.labels(), value, CONTENT_LIMITS.faqAnswer);
  }

  protected newGroup(): void {
    this.problem.set(null);
    this.form.set({ kind: 'group', id: null, title: '' });
  }

  protected newEntry(groupId: string): void {
    this.problem.set(null);
    this.form.set({ kind: 'entry', id: null, groupId, question: '', answerMd: '' });
  }

  protected patch(change: Record<string, string>): void {
    this.form.update((f) => (f ? ({ ...f, ...change } as Form) : f));
  }

  protected async save(): Promise<void> {
    const f = this.form();
    if (!f) return;
    const kind: ContentKind = f.kind === 'group' ? 'faq_group' : 'faq_entry';
    const fields = f.kind === 'group' ? { title: f.title } : { question: f.question, answerMd: f.answerMd };
    const check = validateContentFields(kind, fields);
    if (!check.ok) {
      this.problem.set(problemKey(check.reason));
      return;
    }
    this.problem.set(null);
    const res =
      f.kind === 'group'
        ? f.id ? await this.store.updateGroup(f.id, fields) : await this.store.createGroup({ title: f.title })
        : f.id ? await this.store.updateEntry(f.id, { ...fields, groupId: f.groupId }) : await this.store.createEntry({ groupId: f.groupId, question: f.question, answerMd: f.answerMd });
    if (res.ok) this.form.set(null); // on failure the form stays, with its text
  }

  protected moveGroup(index: number, by: -1 | 1): void {
    const ids = moved(this.store.groups().map((g) => g.id), index, by);
    if (ids) void this.store.reorder('faq_group', ids);
  }

  /** Entries are ordered within their group: only that group's rows are sent. */
  protected moveEntry(groupId: string, index: number, by: -1 | 1): void {
    const ids = moved(this.store.entriesOf(groupId).map((e) => e.id), index, by);
    if (ids) void this.store.reorder('faq_entry', ids);
  }

  protected async removeGroup(id: string): Promise<void> {
    if ((await this.store.remove('faq_group', id)).ok) this.confirming.set(null);
  }

  protected async removeEntry(id: string): Promise<void> {
    if ((await this.store.remove('faq_entry', id)).ok) this.confirming.set(null);
  }
}
