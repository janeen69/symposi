import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IonButton } from '@ionic/angular';
import { type LabelKey, type TextProblem } from '@symposi/domain';
import type { Labels } from '@symposi/ui';

/** The label key that explains a validation reason (the same keys the repositories return). */
export const problemKey = (reason: TextProblem): LabelKey => `content.error.${reason}` as LabelKey;

/** The label of a stored label key, or the generic one if it is not a known label. */
export const text = (labels: Labels, key: string | null): string => (key ? labels.t(key) : '');

/**
 * An inline "are you sure" for a delete: no modal, so it works the same in tests and on a phone.
 * `body` is already resolved text (it may name a count).
 */
@Component({
  selector: 'sym-confirm-delete',
  imports: [IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="alertdialog" data-testid="confirm" [attr.aria-label]="labels().t('manage.common.delete_title')">
      <strong>{{ labels().t('manage.common.delete_title') }}</strong>
      <p>{{ body() }}</p>
      <ion-button size="small" color="danger" data-testid="confirm-yes" [disabled]="busy()" (click)="confirmed.emit()">{{ labels().t('manage.common.delete') }}</ion-button>
      <ion-button size="small" fill="outline" data-testid="confirm-no" (click)="cancelled.emit()">{{ labels().t('manage.common.cancel') }}</ion-button>
    </div>
  `,
})
export class ConfirmDeleteComponent {
  readonly labels = input.required<Labels>();
  readonly body = input.required<string>();
  readonly busy = input(false);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}

/** Up and down buttons for one row of an ordered list. */
@Component({
  selector: 'sym-move-buttons',
  imports: [IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-button size="small" fill="clear" data-testid="move-up" [disabled]="disabled() || first()" [attr.aria-label]="labels().t('manage.common.move_up')" (click)="up.emit()">↑</ion-button>
    <ion-button size="small" fill="clear" data-testid="move-down" [disabled]="disabled() || last()" [attr.aria-label]="labels().t('manage.common.move_down')" (click)="down.emit()">↓</ion-button>
  `,
})
export class MoveButtonsComponent {
  readonly labels = input.required<Labels>();
  readonly first = input(false);
  readonly last = input(false);
  readonly disabled = input(false);
  readonly up = output<void>();
  readonly down = output<void>();
}

/** The ids of an ordered list after moving item `index` one place (`-1` up, `1` down); null if it cannot move. */
export function moved(ids: readonly string[], index: number, by: -1 | 1): string[] | null {
  const to = index + by;
  if (index < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export const characters = (labels: Labels, value: string, max: number): string => labels.t('manage.common.characters', { count: [...value].length, max });

