import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { IonButton } from '@ionic/angular';
import { MarkdownComponent } from '@symposi/angular-core';
import { SCHEDULE_LIMITS, validateScheduleFields, type LabelKey } from '@symposi/domain';
import { characters, ConfirmDeleteComponent, problemKey } from './editor-bits';
import { ScheduleGateComponent } from './status.component';
import { useScheduleEditor } from './common';

type Form = { id: string | null; name: string; jobTitle: string; company: string; bioMd: string };
const blank: Form = { id: null, name: '', jobTitle: '', company: '', bioMd: '' };

/** Speakers of this event: organiser-entered records (not accounts). Everything typed is plain text or Markdown rendered from a tree. */
@Component({
  selector: 'sym-speakers-edit-page',
  imports: [IonButton, MarkdownComponent, ScheduleGateComponent, ConfirmDeleteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input, textarea { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } textarea { min-height: 6em; }`,
  template: `
    <h2>{{ labels().t('manage.speakers.title') }}</h2>
    @if (canEdit()) {
      <ion-button data-testid="new-speaker" [disabled]="store.busy()" (click)="start(blank)">{{ labels().t('manage.speakers.new') }}</ion-button>
    }
    <sym-schedule-gate>
      @if (form(); as f) {
        <form data-testid="speaker-form" (submit)="$event.preventDefault(); save()">
          <label for="s-name">{{ labels().t('manage.speakers.field_name') }}</label>
          <input id="s-name" data-testid="field-name" [value]="f.name" (input)="patch({ name: $any($event.target).value })" />
          <label for="s-title">{{ labels().t('manage.speakers.field_job_title') }}</label>
          <input id="s-title" data-testid="field-job-title" [value]="f.jobTitle" (input)="patch({ jobTitle: $any($event.target).value })" />
          <label for="s-company">{{ labels().t('manage.speakers.field_company') }}</label>
          <input id="s-company" data-testid="field-company" [value]="f.company" (input)="patch({ company: $any($event.target).value })" />
          <label for="s-bio">{{ labels().t('manage.speakers.field_bio') }}</label>
          <textarea id="s-bio" data-testid="field-bio" [value]="f.bioMd" (input)="patch({ bioMd: $any($event.target).value })"></textarea>
          <small data-testid="bio-count">{{ characters(f.bioMd) }}</small>
          <article data-testid="preview"><sym-markdown [source]="f.bioMd" /></article>
          @if (problem(); as p) { <p data-testid="form-error" role="alert">{{ labels().t(p) }}</p> }
          <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          <ion-button fill="outline" data-testid="cancel" (click)="form.set(null)">{{ labels().t('manage.common.cancel') }}</ion-button>
        </form>
      }
      @if (store.speakers().length === 0) { <p data-testid="empty">{{ labels().t('manage.speakers.empty') }}</p> }
      <ul>
        @for (speaker of store.speakers(); track speaker.id) {
          <li data-testid="speaker-row">
            <strong data-testid="speaker-name">{{ speaker.name }}</strong>
            <small data-testid="speaker-state">{{ speaker.isPublished ? labels().t('manage.common.published') : labels().t('manage.common.draft') }}</small>
            @if (speaker.jobTitle || speaker.company) { <span data-testid="speaker-role">{{ [speaker.jobTitle, speaker.company].filter(present).join(', ') }}</span> }
            @if (speaker.bioMd) { <sym-markdown [source]="speaker.bioMd" /> }
            @if (canEdit()) {
              <ion-button size="small" fill="outline" data-testid="edit" [disabled]="store.busy()" (click)="start({ id: speaker.id, name: speaker.name, jobTitle: speaker.jobTitle ?? '', company: speaker.company ?? '', bioMd: speaker.bioMd ?? '' })">{{ labels().t('manage.common.edit') }}</ion-button>
              <ion-button size="small" fill="outline" data-testid="toggle-publish" [disabled]="store.busy()" (click)="store.setPublished('speaker', speaker.id, !speaker.isPublished)">
                {{ speaker.isPublished ? labels().t('manage.common.unpublish') : labels().t('manage.common.publish') }}
              </ion-button>
              <ion-button size="small" fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(speaker.id)">{{ labels().t('manage.common.delete') }}</ion-button>
              @if (confirming() === speaker.id) {
                <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.speakers.delete_body', { count: sessionCount(speaker.id) })" [busy]="store.busy()" (confirmed)="remove(speaker.id)" (cancelled)="confirming.set(null)" />
              }
            }
          </li>
        }
      </ul>
    </sym-schedule-gate>
  `,
})
export class SpeakersEditPage {
  private readonly editor = useScheduleEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly blank = blank;
  protected readonly form = signal<Form | null>(null);
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly confirming = signal<string | null>(null);
  protected readonly present = (v: string | null): v is string => !!v;

  protected characters(value: string): string {
    return characters(this.labels(), value, SCHEDULE_LIMITS.speakerBio);
  }

  protected sessionCount(speakerId: string): number {
    return this.store.sessionSpeakers().filter((l) => l.speakerId === speakerId).length;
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
    const orNull = (v: string) => (v.trim() === '' ? null : v);
    const fields = { name: f.name, jobTitle: orNull(f.jobTitle), company: orNull(f.company), bioMd: orNull(f.bioMd) };
    const check = validateScheduleFields('speaker', fields);
    if (!check.ok) {
      this.problem.set(problemKey(check.reason as never));
      return;
    }
    this.problem.set(null);
    const res = f.id ? await this.store.updateSpeaker(f.id, fields) : await this.store.createSpeaker(fields);
    if (res.ok) this.form.set(null);
  }

  protected async remove(id: string): Promise<void> {
    if ((await this.store.remove('speaker', id)).ok) this.confirming.set(null);
  }
}
