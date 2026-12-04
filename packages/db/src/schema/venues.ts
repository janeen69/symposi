import { sql } from 'drizzle-orm';
import { check, pgTable, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { CONTENT_LIMITS } from '@symposi/domain';
import { contentColumns, contentConstraints, contentPolicies, maxChars, notBlank } from './content-policies';

// A named place. Name and address are plain text; notes are Markdown. Names are unique per event
// ignoring letter case and surrounding whitespace (btrim alone strips only spaces, not tabs or line breaks).
export const venues = pgTable(
  'venues',
  {
    ...contentColumns(),
    name: text('name').notNull(),
    address: text('address'),
    notesMd: text('notes_md'),
  },
  (t) => [
    ...contentConstraints('venues', t),
    // Target of the composite foreign key from rooms.
    unique('venues_event_id_id_key').on(t.eventId, t.id),
    uniqueIndex('venues_event_name_key').on(t.eventId, sql`lower(btrim(${t.name}, ' ' || chr(9) || chr(10) || chr(13)))`),
    check('venues_name_check', sql`${notBlank(t.name)} and ${maxChars(t.name, CONTENT_LIMITS.venueName)}`),
    check('venues_address_check', sql`${t.address} is null or (${notBlank(t.address)} and ${maxChars(t.address, CONTENT_LIMITS.venueAddress)})`),
    check('venues_notes_check', sql`${t.notesMd} is null or (${notBlank(t.notesMd)} and ${maxChars(t.notesMd, CONTENT_LIMITS.venueNotes)})`),
    ...contentPolicies('venues', t),
  ],
).enableRLS();
