import { computed, inject } from '@angular/core';
import { ActiveEventStore, ContentEditorStore, DEFAULT_LABELS, EditingStore, PollEditorStore, ScheduleEditorStore } from '@symposi/angular-core';

/** What every editor screen needs: the store, the event's labels, and whether the person may edit. */
export function useEditor() {
  const store = inject(ContentEditorStore);
  const active = inject(ActiveEventStore);
  const editing = inject(EditingStore);
  const labels = computed(() => active.labels() ?? DEFAULT_LABELS);
  return { store, labels, canEdit: editing.canEdit };
}

/** The same for the schedule screens: the schedule store, the labels, whether the person may edit, and the event's time zone. */
export function useScheduleEditor() {
  const store = inject(ScheduleEditorStore);
  const content = inject(ContentEditorStore); // venues, for a room's venue
  const active = inject(ActiveEventStore);
  const editing = inject(EditingStore);
  const labels = computed(() => active.labels() ?? DEFAULT_LABELS);
  const timeZone = computed(() => active.event()?.timezone ?? 'UTC');
  return { store, content, labels, canEdit: editing.canEdit, timeZone };
}

/** The same for the polls screens: the polls store, the schedule store (for the session picker), the labels, whether the person may edit, and the event's time zone. */
export function usePollEditor() {
  const store = inject(PollEditorStore);
  const schedule = inject(ScheduleEditorStore);
  const active = inject(ActiveEventStore);
  const editing = inject(EditingStore);
  const labels = computed(() => active.labels() ?? DEFAULT_LABELS);
  const timeZone = computed(() => active.event()?.timezone ?? 'UTC');
  return { store, schedule, labels, canEdit: editing.canEdit, timeZone };
}
