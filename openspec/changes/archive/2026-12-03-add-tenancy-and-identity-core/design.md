# Design

## Context

Greenfield: no schema, apps or packages exist yet (scaffold is done directly before this change). Constraints come from the project context: shared tables only, RLS on every table, Drizzle defines schema/policies/migrations, apps reach data only through supabase-js in `packages/data-access`, `service_role` only in Edge Functions, organiser roles need AAL2. Requirements are in `specs/`; motivation in proposal.md.

## Goals / Non-Goals

**Goals:**
- A schema where cross-tenant references are impossible at the database level.
- Policies readable and testable: one helper function per concept, reused everywhere.
- A pgTAP harness later changes can reuse for their own tables.

**Non-Goals:**
- Sign-in, MFA enrolment, invite emails, and the email proof-of-ownership flow (all `add-auth-sign-in`).
- Client code in `packages/data-access`, `packages/auth` or the apps.
- Realtime channels: none are used or opened by this change.
- Storage buckets: none. Image columns hold object paths only; buckets and policies come with the first change that uploads files.

## Decisions

### 1. Data paths
| Path | Used for |
|---|---|
| supabase-js (RLS) | All client reads and permitted organiser writes on every table below |
| Database triggers (security definer) | Linking pre-account memberships on email verification, creating profile rows on first sign-in, anonymising memberships on account deletion, seeding default attendee types for new organisations |
| Edge Function + server-side Drizzle | Creating orgs/events (platform repo). No Edge Function is added by this change |

Any later Edge Function that acts on behalf of a user runs its queries in a transaction that sets `role authenticated` and the caller's JWT claims, and re-checks the caller's role (organiser at AAL2 of that event) in code before using a privileged connection. Proof of ownership of an additional email address (sending and checking a code, with rate limiting) is not part of this change; it belongs to `add-auth-sign-in`, which will set `verified_at` through a privileged path and thereby trigger linking.

### 2. Tables

All timestamps `timestamptz`; all ids `uuid` generated client- or server-side; snake_case.

| Table | Tenant columns | Key constraints | Indexes |
|---|---|---|---|
| `organisations` | (is the tenant) | pk id; unique slug | slug |
| `events` | organisation_id fk | pk id; **unique (organisation_id, id)**; unique (organisation_id, slug); status enum check; timezone validated against `pg_timezone_names`; end >= start; colour hex checks | organisation_id |
| `profiles` | none (global) | pk/fk user_id -> auth.users on delete cascade | user_id |
| `user_emails` | none (global) | pk id; fk user_id cascade; unique (lower(email)); verified_at null = unverified | user_id; unique lower(email) |
| `attendee_types` | organisation_id | pk id; unique (organisation_id, id); unique (organisation_id, name) | organisation_id |
| `event_memberships` | organisation_id, event_id | pk id; fk (organisation_id, event_id) -> events; fk (organisation_id, attendee_type_id) -> attendee_types; user_id nullable fk auth.users on delete set null; email nullable; roles `text[]` check non-empty and subset of allowed roles; **unique (event_id, user_id)** where user_id not null; **unique (event_id, lower(email))** where user_id is null; check (user_id is not null or email is not null); **unique (event_id, id)** | event_id, user_id, organisation_id, lower(email) |
| `sponsors` (stub) | organisation_id, event_id | pk id; fk (organisation_id, event_id) -> events; unique (event_id, id) | event_id, organisation_id |
| `sponsor_memberships` | organisation_id, event_id | pk id; fk (event_id, sponsor_id) -> sponsors; **fk (event_id, user_id) -> event_memberships (event_id, user_id)** with cascade delete; role check; unique (sponsor_id, user_id) | event_id, sponsor_id, user_id |

`profiles` is split into `profiles` (public fields) and `profile_private` (preferences), both keyed by user_id. Separate tables, not column-level grants, so each gets plain row-level policies and tests.

Roles are an enum-like `text[]` with a check rather than a Postgres enum, so adding a role is a normal migration. Role values are a platform constant (not organiser-managed), unlike attendee types.

### 3. Pre-account attendees: nullable `user_id` plus email
Chosen over a separate `attendees` table: one place to evaluate access, and linking is a single update. Unlinked rows never grant access because every helper matches on `user_id = auth.uid()`. A privileged `SECURITY DEFINER` function `private.link_memberships_for_verified_email(user_id)` is run by a trigger on `user_emails` as soon as a row is inserted or updated with `verified_at` set, in the same transaction as the verification, and sets `user_id` on matching unlinked rows. This also covers first sign-in, where the provider has already confirmed the primary email. It is granted to no API role. Chosen over an Edge Function because clients cannot set `verified_at`, so the trigger is the single choke point, and it needs no extra deployable. A uniqueness conflict (the user already has a membership in that event) merges roles and deletes the unlinked row. Alternative rejected: a separate table, which doubles the policies and the revocation logic.

### 4. RLS helper functions
`security definer`, `stable`, fixed `search_path`, in a non-exposed schema (`private`) so they are not callable as RPC:

- `private.is_event_member(event_id)`
- `private.has_event_role(event_id, role[])` (matches `user_id = auth.uid()`)
- `private.is_organiser(event_id, min_role)` — requires AAL2 via `auth.jwt() ->> 'aal' = 'aal2'`
- `private.shares_visible_event(other_user_id)`

Security definer avoids policy recursion between `events` and `event_memberships`. Each is covered by pgTAP, and policies call helpers only, never inline joins.

### 5. Policies per table (summary)
| Table | select | insert | update | delete |
|---|---|---|---|---|
| organisations | member of any event of the org | none (privileged) | none | none |
| events | organiser (any status) or member with status in (published, live) | none | organiser owner/editor at AAL2; status column owner only (via column check in a trigger) | none |
| profiles | owner, or `shares_visible_event` | owner (own id) | owner | owner |
| profile_private | owner only | owner | owner | owner |
| user_emails | owner | owner, verified forced false | owner, verified column immutable (trigger) | owner |
| attendee_types | members of the org's events | owner/editor at AAL2 for orgs they organise | same | same, blocked if referenced |
| event_memberships | own row; organisers of the event | owner/editor (attendee, speaker roles); owner for organiser roles | same split; no self role change | same split |
| sponsors | members of the event | organisers | organisers | organisers |
| sponsor_memberships | own row and rows of own sponsor; organisers of the event | organisers | organisers | organisers |

Anonymous role has no grants. No policy uses `true`. Verified-email and self-role protections are enforced with BEFORE triggers where column-level `with check` cannot express them.

### 6. Last-owner protection
A constraint trigger on `event_memberships` rejects any change that leaves a published or live event without an `organiser_owner`. Alternative rejected: leave it to app code, since the context requires the database to enforce invariants.

### 7. Offline behaviour
No attendee feature reads or writes data in this change. Revocation contract for the later sync layer: a membership delete means the membership query stops returning the event; the client clears local data for events that disappear (specified in the spec). No outbox operations are introduced.

### 8. Testing harness
pgTAP under `supabase/tests`. A fixture helper creates two organisations, two events in one, one in the other, and users for every role at AAL1/AAL2, and a `tests.as_user(id, aal)` helper sets JWT claims. A generic test fails the suite when any table in `public` has RLS disabled or no policy. Every table gets denial tests for: other organisation, other event, each lower role, anonymous, AAL1 organiser.

### 9. Types
`packages/domain` exports role, event status and sponsor role constants generated from the Drizzle schema, not hand-copied.

## Risks / Trade-offs

- [Policy recursion or helper bugs expose data] → security definer helpers with a fixed `search_path`, isolation tests for every table, and the generic RLS-coverage test.
- [Helper functions called per row slow large reads] → mark `stable`, index (event_id, user_id), and review plans on seed data before archive.
- [Security definer functions are a privilege-escalation surface] → live in a non-exposed schema, take no user-supplied ids for identity, and only read.
- [Migrations cannot be edited after commit] → review generated SQL carefully before merge; fixes are new migrations.
- [Merging roles on link could surprise organisers] → merge is union only and is logged in the function's result for later audit tooling.
- [Stub `sponsors` table may need reshaping] → it holds only id, org, event and name, so later changes extend it instead of replacing it.
- [Deleted-account memberships lose the person's identity but keep an email column] → on account deletion the cascade nulls `user_id` and also clears `email` on those rows.

## Migration Plan

New schema only, applied through `supabase db reset` locally and standard migration in hosted environments. No data to migrate. Rollback before first deploy is by squashing unmerged migrations; after deploy, by a forward migration. Seed script creates default attendee types per organisation and a demo organisation with two events for local development.

## Open Questions

- Whether the platform repo wants direct DB functions (`create_event`) or only Edge Functions for provisioning. Either fits this schema; decide when `apps/platform` is planned.
- Whether `events.slug` stays organisation-unique or becomes globally unique, pending the event URL decision (it only affects one index).
