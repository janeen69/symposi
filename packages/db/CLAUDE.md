# packages/db

Drizzle schema, RLS policies and migrations for the core database. Specs: `openspec/specs/`
(`tenancy/`, `identity/`, `access/`). Schema edits only via generated migrations, reviewed as SQL.

## Workflow

1. Edit `src/schema/*.ts` (tables, constraints, policies via `pgPolicy`).
2. `npm run db:generate`, then read the SQL in `supabase/migrations/`.
3. Hand-written SQL (functions, triggers, grants): `npx drizzle-kit generate --custom --name=<name> --config packages/db/drizzle.config.ts`, then fill in the empty file.
4. `npm run db:reset` then `npm run db:test`. `npm run db:generate` must then report "No schema changes".

Order matters: a policy that calls a helper function needs the function to exist first, so write the
helper migration before the migration that generates the policy. Helper bodies are plpgsql, which is
not validated until run, so they can read tables created later. Migrations already committed are
never edited; add a new one.

## Tenancy model

- Shared tables only. Tenant-owned tables carry `organisation_id`; event-owned tables also carry `event_id`. Both indexed.
- `events` has `unique (organisation_id, id)`. Event-owned tables use the composite foreign key
  `(organisation_id, event_id) -> events (organisation_id, id)`, so a row cannot point at another organisation's event.
- Roles are rows in `event_memberships` (`roles text[]`), never user flags. `user_id` is null for attendees
  registered by email before they have an account; such rows grant nothing until linked.
- `sponsor_memberships` has a composite foreign key to `event_memberships (event_id, user_id)`: sponsor staff must be members of the event, and losing the event membership removes the sponsor role.
- Platform-defined lists (event status, event roles, sponsor roles) live in `packages/domain`; CHECK constraints are built from them. Organiser-managed lists (attendee types) are tables.

## Helper functions (schema `private`, not exposed through the API)

All pin `search_path` to empty and take identity only from the JWT (`auth.uid()`, `auth.jwt()`).
`SECURITY DEFINER` ones read memberships without recursing through that table's own RLS.

| Function | Meaning |
|---|---|
| `is_event_member(event)` | attendee or speaker of the event (organiser-only does not count) |
| `has_event_role(event, roles[])` | holds any of the roles; ignores AAL |
| `is_organiser(event, min)` | organiser role at least `min` AND session is AAL2. `min`: `organiser_viewer`, `organiser_editor`, `organiser_owner`; anything else raises |
| `is_org_member(org)`, `is_org_organiser(org)` | organisation-level versions |
| `shares_visible_event(user)` | caller can see that user's public profile via a common visible event |
| `can_manage_membership(event, roles[], user)` | owner for organiser roles, editor for attendee/speaker, never one's own row |
| `is_sponsor_member(sponsor)` | caller belongs to the sponsor |
| `link_memberships_for_verified_email(user)` | privileged; granted to no API role; run by a trigger |

## Triggers worth knowing

- `events`: only an organiser owner can change `status`; `id` and `organisation_id` are immutable for end users. Contexts with no end user (`auth.uid()` is null) are exempt.
- `user_emails`: lower-cases addresses; editing an address resets verification; only privileged code can set `verified_at`. Setting `verified_at` links matching email-only memberships (`link_memberships_for_verified_email`).
- `auth.users` insert/confirm: creates `profiles`, `profile_private` and the primary `user_emails` row, verified when the provider confirmed it.
- `event_memberships`: a published or live event always keeps one linked `organiser_owner`; deleting an account nulls `user_id` and sets `anonymised_at` (email cleared); new organisations get the six default attendee types.
- Schedule tables (`tracks`, `rooms`, `session_types`, `speakers`, `sessions`, `session_speakers`): the shared `guard_event_content` trigger records `updated_by` and refuses to move a row to another event. Links from sessions to room, track and type, and from rooms to venues, are composite foreign keys with `ON DELETE SET NULL (column)` (so the event stays), which Drizzle cannot express: they live in the hand-written `0022` migration. `public.set_session_speakers(session, speaker_ids[])` (SECURITY INVOKER, editor check inside) replaces a session's ordered speakers atomically.

## Testing (supabase/tests/database)

pgTAP files run in name order. `000-helpers.sql` is intentionally not wrapped in a transaction so the
`tests` schema persists; every other file begins and rolls back.

- `tests.build_fixture()`: users for every role, organisations A and B, events a1 and a2 (organisation A) and b1 (organisation B), one membership per user. IDs via `tests.user_id('owner_a')`, `tests.org_id('a')`, `tests.event_id('a1')`.
- `tests.as_user(name_or_uuid, 'aal1'|'aal2')`, `tests.as_anon()`, `tests.as_postgres()` switch role and JWT claims.
- `tests.rows_affected(sql)` returns how many rows a DML statement changed; RLS denial of UPDATE/DELETE shows as 0 rows, denial of INSERT raises `42501`.
- `002-rls-coverage.sql` fails if any `public` table has RLS disabled or no policy.
- Every table needs denial tests: other organisation, other event, each lower role, anonymous, organiser at AAL1.

## Performance note (checked on 20,000 memberships / 5,000 profiles)

Policies call helper functions per row. Queries filtered by id, `user_id` or `event_id` use the
indexes and take under about 12 ms (a 200-person attendee directory: 11 ms). An unfiltered
`select *` on `event_memberships` or `profiles` is a sequential scan that calls the helper once per
row (about 160 to 450 ms at that size) and grows linearly. `packages/data-access` repositories must
therefore always filter by event or user. If an unfiltered read is ever needed, replace the per-row
call with a set-returning helper (`id in (select private.organised_event_ids())`) in a new migration.
