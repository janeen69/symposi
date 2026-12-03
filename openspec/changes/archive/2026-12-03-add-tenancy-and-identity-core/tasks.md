# Tasks

Prerequisite (done directly, outside this change): monorepo scaffold with `packages/db`, `supabase/`, local Supabase and Nx lint/test targets.

## 1. Database foundations and test harness

- [x] 1.1 Add Drizzle config and a `private` schema for helper functions in `packages/db`; verify `npx drizzle-kit generate` runs and produces SQL that creates the schema
- [x] 1.2 Create pgTAP helpers in `supabase/tests` (`tests.as_user(user_id, aal)`, `tests.as_anon()`, and a fixture builder with a user per role; the organisation, event and membership rows (two organisations, two events in one, one in the other) are added to the fixture in 2.4 and 4.3 once those tables exist); verify `npx supabase test db` runs a smoke test using them
- [x] 1.3 Add the generic coverage test failing when any `public` table has RLS disabled or no policy; verify it fails against a deliberately unprotected scratch table and passes without it

## 2. Organisations and events

- [x] 2.1 Define `organisations` and `events` in the Drizzle schema (slug uniqueness, `unique (organisation_id, id)`, status check, IANA timezone validation, date order, colour and storage-path checks, indexes); review the generated migration SQL
- [x] 2.2 Define `attendee_types` and `event_memberships` (moved up from group 4 because the event helpers and policies need membership rows to be tested) (composite FKs, role check, plain unique on (event_id, user_id) so it can be a foreign key target, unlinked-email uniqueness, anonymised_at marker, nullable `user_id` with email); review generated SQL; also add their minimal select policies so the RLS coverage test stays green
- [x] 2.3 Add RLS policies, the owner-only status trigger, and the `private` helpers `is_event_member`, `has_event_role`, `is_organiser` (AAL2); verify helper behaviour in pgTAP
- [x] 2.4 Write pgTAP isolation tests for both tables covering every scenario in `specs/tenancy/organisations-and-events/spec.md`: anonymous, other organisation, other event in same organisation, each role, AAL1 organiser, status visibility, constraint rejections; verify `npx supabase test db` passes

## 3. Profiles and emails

- [x] 3.1 Define `profiles`, `profile_private` and `user_emails` (lower-case unique email, cascade on auth user delete); review generated SQL
- [x] 3.2 Add the `shares_visible_event` helper, policies, the verified-column immutability trigger, and the reset-on-edit trigger; verify in pgTAP
- [x] 3.3 Write pgTAP tests for every scenario in `specs/identity/user-profiles/spec.md`, including organiser denial on private fields, unrelated and same-organisation-different-event denial, and account-deletion cascade; verify `npx supabase test db` passes

## 4. Event memberships and attendee types

- [x] 4.1 Add policies (own row, organiser read; owner/editor split for attendee, speaker and organiser roles; no self role change), and the last-owner constraint trigger (the account-deletion anonymising trigger was already added in migration 0007 during group 3 because the profile deletion test needed it; its tests are in 4.3); verify in pgTAP
- [x] 4.2 Seed default attendee types per organisation (Delegate, VIP, Speaker, Exhibitor, Press, Staff) in the seed script and verify with a query after `npx supabase db reset`
- [x] 4.3 Write pgTAP tests for `specs/access/event-memberships/spec.md` memberships scenarios: cross-organisation FK, unique constraints, each role's allowed and denied writes, AAL1 vs AAL2, last-owner protection, revocation on delete and role removal, account deletion anonymising memberships; verify `npx supabase test db` passes

## 5. Linking pre-account memberships

- [x] 5.1 Implement the privileged `private.link_memberships_for_verified_email` function (union merge on conflict) and a trigger on `user_emails` that runs it when an address becomes verified; verify with the pgTAP linking tests in 5.3 (no Edge Function: see design.md)
- [x] 5.2 Ensure the linking function is not callable by any API role and that `service_role` is not used outside `supabase/functions`; verify with a pgTAP privilege test and an `npm run check:service-role` script that passes on the repo and fails on a planted violation
- [x] 5.3 Write pgTAP tests for the linking scenarios: link on verification, secondary email match, unverified email does not link, client cannot set `user_id` directly, merge on conflict; verify they pass

## 6. Sponsors anchor and sponsor memberships

- [x] 6.1 Define the minimal `sponsors` table and `sponsor_memberships` with composite FKs to events, sponsors and event memberships (cascade delete); review generated SQL
- [x] 6.2 Add policies for own-sponsor reads and organiser-only writes; verify in pgTAP
- [x] 6.3 Write pgTAP tests for the sponsor scenarios in `specs/access/event-memberships/spec.md`: non-attendee rejected, cross-event rejected, sponsor roles cannot manage, cross-event organiser denied, cascade on membership removal; verify they pass

## 7. Shared types and documentation

- [x] 7.1 Generate DB types (`npm run db:types`) and export role, event status and sponsor role constants from `packages/domain` derived from the schema; verify a unit test fails if the constants drift from the database check values
- [x] 7.2 Document the tenancy model, helper functions and test harness in `packages/db/CLAUDE.md` or `docs/`, and fill in the confirmed commands in the root `CLAUDE.md`; verify the documented commands run as written
- [x] 7.3 Write a handover note in `docs/` for the private platform repo on how to provision organisations, events and organiser owners; verify it lists each privileged operation named in the proposal's Impact section

## 8. Integration checks

- [x] 8.1 Run `npx supabase db reset` from empty and verify all migrations and seeds apply cleanly
- [x] 8.2 Review query plans on seeded data for membership-based policies and confirm indexes are used
- [x] 8.3 Run unit tests, typecheck and `npx supabase test db` (no lint target exists until the Nx scaffold; it was not run); regenerate DB types and confirm no diff; run Playwright only if an e2e suite exists (none is added by this change)
- [x] 8.4 Run `openspec validate add-tenancy-and-identity-core --strict` and confirm it passes

## Workflow follow-up

- Update `openspec/config.yaml` glossary status wording (`ended` to `live`) and record the pre-account attendee decision when archiving.
- Archive the change after review and verify the resulting main specs.
