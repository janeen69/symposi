import { sql } from 'drizzle-orm';
import { check, pgTable, text, unique } from 'drizzle-orm/pg-core';
import { CONTENT_LIMITS, SLUG_PATTERN } from '@symposi/domain';
import { contentColumns, contentConstraints, contentPolicies, maxChars, notBlank } from './content-policies';

// A titled page (About, Wi-Fi, ...) with a Markdown body, reachable by a slug unique in its event.
export const infoPages = pgTable(
  'info_pages',
  {
    ...contentColumns(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    bodyMd: text('body_md').notNull(),
  },
  (t) => [
    ...contentConstraints('info_pages', t),
    unique('info_pages_event_id_slug_key').on(t.eventId, t.slug),
    check('info_pages_slug_check', sql`${t.slug} ~ ${sql.raw(`'${SLUG_PATTERN.source}'`)} and ${maxChars(t.slug, CONTENT_LIMITS.slug)}`),
    check('info_pages_title_check', sql`${notBlank(t.title)} and ${maxChars(t.title, CONTENT_LIMITS.pageTitle)}`),
    check('info_pages_body_check', sql`${notBlank(t.bodyMd)} and ${maxChars(t.bodyMd, CONTENT_LIMITS.pageBody)}`),
    ...contentPolicies('info_pages', t),
  ],
).enableRLS();
