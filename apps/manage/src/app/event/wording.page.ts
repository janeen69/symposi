import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { IonButton } from '@ionic/angular';
import { ActiveEventStore, NETWORK, LABELS_REPOSITORY } from '@symposi/angular-core';
import { ATTENDEE_LABEL_KEYS, LABEL_DEFAULTS, labelParams, validateLabelOverride, type LabelKey } from '@symposi/domain';
import { useEditor } from './common';

type Load = 'loading' | 'ready' | 'offline' | 'error';

/**
 * The attendee-facing wording of the open event: each text with its default and the event's override.
 * Organiser screens' own text is not listed. Overrides are read from, and written through, the labels repository (RLS decides).
 */
@Component({
  selector: 'sym-wording-page',
  imports: [IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `textarea { display: block; width: 100%; font: inherit; padding: 6px; box-sizing: border-box; } li { margin: 12px 0; } .key { font-family: monospace; }`,
  template: `
    <h2>{{ labels().t('manage.wording.title') }}</h2>
    <p>{{ labels().t('manage.wording.intro') }}</p>
    <label><input type="checkbox" data-testid="filter-changed" [checked]="onlyChanged()" (change)="onlyChanged.set($any($event.target).checked)" /> {{ labels().t('manage.wording.filter_changed') }}</label>
    @if (error(); as key) { <p data-testid="editor-error" role="alert">{{ labels().t(key) }}</p> }
    @switch (load()) {
      @case ('loading') { <p data-testid="loading" role="status">{{ labels().t('shell.loading') }}</p> }
      @case ('offline') { <p data-testid="offline" role="status">{{ labels().t('shell.offline.title') }}</p> }
      @case ('error') { <p data-testid="load-error" role="alert">{{ labels().t('shell.error.generic') }}</p> }
      @default {
        @if (rows().length === 0) { <p data-testid="empty">{{ labels().t('manage.wording.empty_changed') }}</p> }
        <ul>
          @for (row of rows(); track row.key) {
            <li data-testid="wording-row" [attr.data-key]="row.key">
              <span class="key" data-testid="wording-key">{{ row.key }}</span>
              @if (row.override !== null) { <small data-testid="wording-changed">{{ labels().t('manage.wording.changed') }}</small> }
              <div>{{ labels().t('manage.wording.default') }}: <span data-testid="wording-default">{{ row.default }}</span></div>
              @if (row.override !== null) { <div>{{ labels().t('manage.wording.override') }}: <span data-testid="wording-override">{{ row.override }}</span></div> }
              @if (row.params.length > 0) { <small data-testid="wording-params">{{ labels().t('manage.wording.placeholders', { names: row.params.join(', ') }) }}</small> }
              @if (canEdit()) {
                @if (editing() === row.key) {
                  <form data-testid="wording-form" (submit)="$event.preventDefault(); save(row.key)">
                    <textarea data-testid="wording-field" [value]="draft()" (input)="draft.set($any($event.target).value)"></textarea>
                    @if (problem(); as p) { <p data-testid="form-error" role="alert">{{ labels().t(p) }}</p> }
                    <ion-button type="submit" size="small" data-testid="save" [disabled]="busy()">{{ busy() ? labels().t('manage.common.saving') : labels().t('manage.common.save') }}</ion-button>
                    <ion-button size="small" fill="outline" data-testid="cancel" (click)="editing.set(null)">{{ labels().t('manage.common.cancel') }}</ion-button>
                  </form>
                } @else {
                  <ion-button size="small" fill="outline" data-testid="edit" [disabled]="busy()" (click)="edit(row.key, row.override ?? row.default)">{{ labels().t('manage.common.edit') }}</ion-button>
                  @if (row.override !== null) {
                    <ion-button size="small" fill="clear" data-testid="reset" [disabled]="busy()" (click)="reset(row.key)">{{ labels().t('manage.wording.reset') }}</ion-button>
                  }
                }
              }
            </li>
          }
        </ul>
      }
    }
  `,
})
export class WordingPage {
  private readonly editor = useEditor();
  private readonly repo = inject(LABELS_REPOSITORY);
  private readonly active = inject(ActiveEventStore);
  private readonly network = inject(NETWORK);
  protected readonly labels = this.editor.labels;
  protected readonly canEdit = this.editor.canEdit;

  protected readonly load = signal<Load>('loading');
  private readonly overrides = signal<Record<string, string>>({});
  protected readonly onlyChanged = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal('');
  protected readonly problem = signal<LabelKey | null>(null);
  protected readonly error = signal<LabelKey | null>(null);
  protected readonly busy = signal(false);
  private eventId: string | null = null;

  protected readonly rows = computed(() => {
    const overrides = this.overrides();
    return ATTENDEE_LABEL_KEYS.map((key) => ({
      key,
      default: LABEL_DEFAULTS[key] as string,
      override: Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : null,
      params: labelParams(key),
    })).filter((r) => !this.onlyChanged() || r.override !== null);
  });

  constructor() {
    effect(() => {
      const id = this.active.event()?.id ?? null;
      untracked(() => void this.open(id));
    });
  }

  protected edit(key: string, value: string): void {
    this.problem.set(null);
    this.draft.set(value);
    this.editing.set(key);
  }

  protected async save(key: string): Promise<void> {
    const event = this.active.event();
    if (!event || this.busy()) return;
    const check = validateLabelOverride(key, this.draft());
    if (!check.ok) {
      this.problem.set(`labels.error.${check.reason}` as LabelKey);
      return;
    }
    this.problem.set(null);
    await this.write(() => this.repo.saveOverride({ organisationId: event.organisationId, eventId: event.id }, key, this.draft()), () => this.editing.set(null));
  }

  protected async reset(key: string): Promise<void> {
    const event = this.active.event();
    if (!event || this.busy()) return;
    await this.write(() => this.repo.resetOverride(event.id, key));
  }

  /** One write at a time; nothing is sent offline; on success the overrides are read again. */
  private async write(op: () => Promise<{ ok: true } | { ok: false; labelKey: LabelKey }>, done?: () => void): Promise<void> {
    if (!this.network.isOnline()) {
      this.error.set('shell.offline.title');
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    try {
      const res = await op();
      if (!res.ok) {
        this.error.set(res.labelKey);
        return;
      }
      done?.();
      await this.read();
    } finally {
      this.busy.set(false);
    }
  }

  private async open(id: string | null): Promise<void> {
    if (id === this.eventId) return;
    this.eventId = id;
    this.overrides.set({});
    this.editing.set(null);
    this.error.set(null);
    this.load.set('loading');
    if (id) await this.read();
  }

  private async read(): Promise<void> {
    const id = this.eventId;
    if (!id) return;
    if (!this.network.isOnline()) {
      this.load.set('offline');
      return;
    }
    const res = await this.repo.listOverrides(id);
    if (id !== this.eventId) return;
    if (res.ok) {
      this.overrides.set(Object.fromEntries(res.value.map((r) => [r.key, r.value])));
      this.load.set('ready');
    } else if (this.load() !== 'ready') this.load.set('error');
    else this.error.set(res.labelKey);
  }
}
