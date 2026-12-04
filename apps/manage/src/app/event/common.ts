import { computed, inject } from '@angular/core';
import { ActiveEventStore, ContentEditorStore, DEFAULT_LABELS, EditingStore } from '@symposi/angular-core';

/** What every editor screen needs: the store, the event's labels, and whether the person may edit. */
export function useEditor() {
  const store = inject(ContentEditorStore);
  const active = inject(ActiveEventStore);
  const editing = inject(EditingStore);
  const labels = computed(() => active.labels() ?? DEFAULT_LABELS);
  return { store, labels, canEdit: editing.canEdit };
}
