import { sql } from 'drizzle-orm';
import { check, pgTable, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { CONTENT_LIMITS } from '@symposi/domain';
import { contentColumns, contentConstraints, contentPolicies, maxChars, notBlank } from './content-policies';

// An organiser-managed FAQ section (not a fixed list in code). Group titles are unique per
// event ignoring letter case and surrounding whitespace (btrim alone strips only spaces, not tabs or line breaks).
export const faqGroups = pgTable(
  'faq_groups',
  {
    ...contentColumns(),
    title: text('title').notNull(),
  },
  (t) => [
    ...contentConstraints('faq_groups', t),
    // Target of the composite foreign key from faq_entries.
    unique('faq_groups_event_id_id_key').on(t.eventId, t.id),
    uniqueIndex('faq_groups_event_title_key').on(t.eventId, sql`lower(btrim(${t.title}, ' ' || chr(9) || chr(10) || chr(13)))`),
    check('faq_groups_title_check', sql`${notBlank(t.title)} and ${maxChars(t.title, CONTENT_LIMITS.faqGroupTitle)}`),
    ...contentPolicies('faq_groups', t),
  ],
).enableRLS();
