// The value lists live in @symposi/domain; the CHECK constraints are built from them here.
// (Organiser-managed lists, such as attendee types, are tables, not constants.)
export {
  EVENT_ROLES,
  EVENT_STATUSES,
  SPONSOR_ROLES,
  type EventRole,
  type EventStatus,
  type SponsorRole,
} from '@symposi/domain';

/** SQL list literal, e.g. 'a', 'b' — for CHECK constraints built from the constants. */
export const sqlList = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');
