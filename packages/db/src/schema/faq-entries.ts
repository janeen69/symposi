import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { CONTENT_LIMITS } from '@symposi/domain';
import { contentColumns, contentConstraints, contentPolicies, maxChars, notBlank } from './content-policies';
import { faqGroups } from './faq-groups';

// A question and its Markdown answer inside a group of the SAME event (composite foreign key).
// Visible to attendees only when the entry AND its group are published.
export const faqEntries = pgTable(
  'faq_entries',
  {
    ...contentColumns(),
    groupId: uuid('group_id').notNull(),
    question: text('question').notNull(),
    answerMd: text('answer_md').notNull(),
  },
  (t) => [
    ...contentConstraints('faq_entries', t),
    foreignKey({
      name: 'faq_entries_group_fk',
      columns: [t.eventId, t.groupId],
      foreignColumns: [faqGroups.eventId, faqGroups.id],
    }).onDelete('cascade'),
    index('faq_entries_event_group_idx').on(t.eventId, t.groupId),
    check('faq_entries_question_check', sql`${notBlank(t.question)} and ${maxChars(t.question, CONTENT_LIMITS.faqQuestion)}`),
    check('faq_entries_answer_check', sql`${notBlank(t.answerMd)} and ${maxChars(t.answerMd, CONTENT_LIMITS.faqAnswer)}`),
    // The group subquery runs under faq_groups' own policy, so an attendee only matches a published group of a visible event.
    ...contentPolicies('faq_entries', t, sql`exists (select 1 from public.faq_groups g where g.id = ${t.groupId})`),
  ],
).enableRLS();
