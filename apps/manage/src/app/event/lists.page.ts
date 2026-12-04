import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { IonButton } from '@ionic/angular';
import { validateScheduleFields, type LabelKey } from '@symposi/domain';
import { ConfirmDeleteComponent, MoveButtonsComponent, moved, problemKey } from './editor-bits';
import { ScheduleGateComponent } from './status.component';
import { useScheduleEditor } from './common';

type ListKind = 'track' | 'room' | 'session_type';
type Form = { kind: ListKind; id: string | null; name: string; venueId: string };
type Row = { id: string; name: string; venueId?: string | null };

/** Tracks, rooms (with an optional venue) and session types: three small ordered lists on one screen. Names are plain text. */
@Component({
  selector: 'sym-lists-edit-page',
  imports: [IonButton, ScheduleGateComponent, ConfirmDeleteComponent, MoveButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `label { display: block; margin-top: 12px; font-weight: 600; } input, select { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; }`,
  template: `
    <h2>{{ labels().t('manage.lists.title') }}</h2>
    <sym-schedule-gate>
      @if (form(); as f) {
        <form data-testid="list-form" (submit)="$event.preventDefault(); save()">
          <label for="l-name">{{ labels().t('manage.lists.field_name') }}</label>
          <input id="l-name" data-testid="field-name" [value]="f.name" (input)="patch({ name: $any($event.target).value })" />
          @if (f.kind === 'room') {
            <label for="l-venue">{{ labels().t('manage.lists.field_venue') }}</label>
            <select id="l-venue" data-testid="field-venue" (change)="patch({ venueId: $any($event.target).value })">
              <option value="" [selected]="f.venueId === ''">{{ labels().t('manage.lists.no_venue') }}</option>
              @for (v of venues(); track v.id) { <option [value]="v.id" [selected]="f.venueId === v.id">{{ v.name }}</option> }
            </select>
          }
          @if (problem(); as p) { <p data-testid="form-error" role="alert">{{ labels().t(p) }}</p> }
          <ion-button type="submit" data-testid="save" [disabled]="store.busy()">{{ store.busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
          <ion-button fill="outline" data-testid="cancel" (click)="form.set(null)">{{ labels().t('manage.common.cancel') }}</ion-button>
        </form>
      }
      @for (section of sections; track section.kind) {
        <section [attr.data-testid]="'section-' + section.kind">
          <h3>{{ labels().t(section.title) }}</h3>
          @if (canEdit()) {
            <ion-button size="small" [attr.data-testid]="'new-' + section.kind" [disabled]="store.busy()" (click)="start({ kind: section.kind, id: null, name: '', venueId: '' })">{{ labels().t(section.newLabel) }}</ion-button>
          }
          @if (rows(section.kind).length === 0) { <p data-testid="empty">{{ labels().t('manage.lists.empty') }}</p> }
          <ul>
            @for (row of rows(section.kind); track row.id; let i = $index; let first = $first; let last = $last) {
              <li data-testid="list-row">
                <strong data-testid="row-name">{{ row.name }}</strong>
                @if (section.kind === 'room' && row.venueId) { <small data-testid="row-venue">{{ venueName(row.venueId) }}</small> }
                @if (canEdit()) {
                  <ion-button size="small" fill="outline" data-testid="edit" [disabled]="store.busy()" (click)="start({ kind: section.kind, id: row.id, name: row.name, venueId: row.venueId ?? '' })">{{ labels().t('manage.common.edit') }}</ion-button>
                  <sym-move-buttons [labels]="labels()" [first]="first" [last]="last" [disabled]="store.busy()" (up)="move(section.kind, i, -1)" (down)="move(section.kind, i, 1)" />
                  <ion-button size="small" fill="clear" color="danger" data-testid="delete" [disabled]="store.busy()" (click)="confirming.set(section.kind + row.id)">{{ labels().t('manage.common.delete') }}</ion-button>
                  @if (confirming() === section.kind + row.id) {
                    <sym-confirm-delete [labels]="labels()" [body]="labels().t('manage.lists.delete_body', { count: used(section.kind, row.id) })" [busy]="store.busy()" (confirmed)="remove(section.kind, row.id)" (cancelled)="confirming.set(null)" />
                  }
                }
              </li>
            }
          </ul>
        </section>
      }
    </sym-schedule-gate>
  `,
})
export class ListsEditPage {
  private readonly editor = useScheduleEditor();
  protected readonly store = this.editor.store;
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;
  protected readonly venues = this.editor.content.venues;
  protected readonly form = signal<Form | null>(null);
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly confirming = signal<string | null>(null);
  protected readonly sections: { kind: ListKind; title: LabelKey; newLabel: LabelKey }[] = [
    { kind: 'track', title: 'manage.lists.tracks', newLabel: 'manage.lists.new_track' },
    { kind: 'room', title: 'manage.lists.rooms', newLabel: 'manage.lists.new_room' },
    { kind: 'session_type', title: 'manage.lists.types', newLabel: 'manage.lists.new_type' },
  ];

  protected rows(kind: ListKind): Row[] {
    return kind === 'track' ? this.store.tracks() : kind === 'room' ? this.store.rooms() : this.store.sessionTypes();
  }

  protected venueName(id: string): string {
    return this.venues().find((v) => v.id === id)?.name ?? '';
  }

  /** How many sessions use the row (shown in the delete confirmation). */
  protected used(kind: ListKind, id: string): number {
    const key = kind === 'track' ? 'trackId' : kind === 'room' ? 'roomId' : 'sessionTypeId';
    return this.store.sessions().filter((s) => s[key] === id).length;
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
    const check = validateScheduleFields(f.kind, { name: f.name });
    if (!check.ok) {
      this.problem.set(problemKey(check.reason as never));
      return;
    }
    this.problem.set(null);
    const s = this.store;
    const venueId = f.venueId === '' ? null : f.venueId;
    const res = f.kind === 'track' ? (f.id ? await s.updateTrack(f.id, { name: f.name }) : await s.createTrack({ name: f.name }))
      : f.kind === 'session_type' ? (f.id ? await s.updateSessionType(f.id, { name: f.name }) : await s.createSessionType({ name: f.name }))
      : f.id ? await s.updateRoom(f.id, { name: f.name, venueId }) : await s.createRoom({ name: f.name, venueId });
    if (res.ok) this.form.set(null);
  }

  protected move(kind: ListKind, index: number, by: -1 | 1): void {
    const ids = moved(this.rows(kind).map((r) => r.id), index, by);
    if (ids) void this.store.reorder(kind, ids);
  }

  protected async remove(kind: ListKind, id: string): Promise<void> {
    if ((await this.store.remove(kind, id)).ok) this.confirming.set(null);
  }
}
