import { Injectable, computed, inject } from '@angular/core';
import { ActiveEventStore } from './active-event';
import { SessionStore } from './session-store';

/**
 * Whether the signed-in person may edit the open event: an editor or owner of that event.
 * Display only (it decides which controls the screens show). The database still decides every write,
 * so a client altered to skip this gets nothing.
 */
@Injectable({ providedIn: 'root' })
export class EditingStore {
  private readonly session = inject(SessionStore);
  private readonly active = inject(ActiveEventStore);

  readonly canEdit = computed(() => {
    const roles = this.session.memberships().find((m) => m.eventId === this.active.event()?.id)?.roles ?? [];
    return roles.includes('organiser_editor') || roles.includes('organiser_owner');
  });
}
