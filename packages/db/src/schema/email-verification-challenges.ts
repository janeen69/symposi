import { sql } from 'drizzle-orm';
import { check, index, integer, pgPolicy, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUsers } from 'drizzle-orm/supabase';

// One row per code sent to prove ownership of an additional email address. Global and
// user-scoped (no organisation or event: it belongs to a person, not a tenant).
// Only the request/confirm Edge Functions, over a privileged connection, ever touch it:
// the single policy denies every client operation. The code itself is never stored, only
// a keyed hash.
export const emailVerificationChallenges = pgTable(
  'email_verification_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Hourly request limit per account.
    index('email_verification_challenges_user_created_idx').on(t.userId, t.createdAt),
    // Per-address limit and the open-challenge lookup.
    index('email_verification_challenges_user_email_created_idx').on(t.userId, t.email, t.createdAt),
    // 5 wrong attempts lock a challenge; the counter never goes past 5.
    check('email_verification_challenges_attempts_check', sql`${t.attempts} >= 0 and ${t.attempts} <= 5`),
    check('email_verification_challenges_email_lower_check', sql`${t.email} = lower(${t.email})`),
    pgPolicy('email_verification_challenges_deny_clients', {
      for: 'all',
      to: authenticatedRole,
      using: sql`false`,
      withCheck: sql`false`,
    }),
  ],
).enableRLS();
