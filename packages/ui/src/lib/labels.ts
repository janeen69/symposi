/**
 * What the shared components need to show text: a resolver of label keys. Every heading, button
 * and message in this package is a label key (registered with an English default in
 * `packages/domain`); there is no literal attendee-facing text here.
 */
export type Labels = { t(key: string, params?: Record<string, unknown>): string };
