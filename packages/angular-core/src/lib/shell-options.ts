import { InjectionToken } from '@angular/core';
import { createEventLabelResolver, type EventLabelResolver } from '@symposi/labels';

/** How the shared pages differ between the apps. */
export type ShellOptions = {
  /** Open the event straight away when a person has exactly one (attendee yes; organisers always see the list). */
  autoOpenSingleEvent: boolean;
  /** Show when the list was last updated and a refresh button (attendee yes: its data is cached; manage always asks the server). */
  showRefresh?: boolean;
};

export const SHELL_OPTIONS = new InjectionToken<ShellOptions>('SHELL_OPTIONS', { providedIn: 'root', factory: () => ({ autoOpenSingleEvent: false }) });

/**
 * Wording for pages shown outside any event: sign-in, MFA, the event list. No event is readable
 * there (and none is open), so they always show the registry defaults.
 */
export const DEFAULT_LABELS: EventLabelResolver = createEventLabelResolver('');
