# Proposal

## Why

Every Symposi feature sits on tenancy (organisation, event) and identity (who a person is, what they may do per event). These tables and their RLS policies are the hardest part to change once migrations are committed, so they are specified and reviewed first. Nothing else can be built safely without them.

## What Changes

Delivers one capability: **a multi-tenant data foundation where every row is scoped to an organisation/event and access is enforced by the database.**

- Core tables: `organisations`, `events`, `profiles`, `user_emails`, `attendee_types` (organiser-managed list, seeded defaults), `event_memberships`, `sponsor_memberships`, plus a minimal `sponsors` anchor (id, organisation, event, name only) so sponsor memberships have a composite FK target. Sponsor content, tiers and management UI are left for later.
- Events carry an IANA timezone, branding (name, dates, logo, colours) and a status: `draft`, `published`, `live`, `archived`.
- One global profile per person, split into public and private fields.
- Users can link additional emails, each verified separately.
- Roles are per-event memberships, never user flags. A membership may exist before an account (`user_id` null) and link when a verified email matches or an invite is accepted.
- Composite foreign keys stop rows referencing another event's data.
- RLS helper functions and explicit policies for every operation on every table, with AAL2 (MFA) required for organiser roles.
- A pgTAP isolation harness plus tests for every table.

## Capabilities

### New Capabilities
- `tenancy/organisations-and-events`: organisations, events, status lifecycle, timezone, branding, and who can read or write them.
- `identity/user-profiles`: global profile with public/private split, and linked, verified user emails.
- `access/event-memberships`: per-event roles, pre-account attendee records and linking, sponsor memberships, revocation, MFA requirement for organiser roles.

### Modified Capabilities
<!-- None: no specs exist yet. -->

## Impact

- **Packages**: `packages/db` (Drizzle schema, RLS, migrations, seed), `packages/domain` (role, status and attendee-type enums derived from the schema). `packages/data-access`, `packages/auth` and the apps are not changed here.
- **Apps**: neither `apps/attendee` nor `apps/manage` is affected.
- **Supabase**: migrations, `supabase/tests` (pgTAP). No Edge Functions or Storage buckets (logo/avatar columns store object paths only).
- **Private platform repo**: must provision organisations, events and organiser memberships using the privileged path; it needs a documented way to grant `organiser_owner` and a way to confirm platform admins from the `platform` schema. It must not create tables in the core schema.

## Security and privacy

- Cross-organisation and cross-event denial is tested for every table and operation, for each role.
- Private profile fields are not visible to organisers by default. Only the profile owner reads them.
- Pre-account memberships link only through a verified email, so an unverified address cannot claim someone else's records.
- Removing a membership revokes access immediately.
- Policies are correct without relying on secrecy (public repo).

## Open decisions and assumptions

- **Pre-account attendees**: assumed `event_memberships.user_id` is nullable with a verified-email match, rather than a separate attendees table. To confirm in review.
- **Event status**: `draft, published, live, archived` (config glossary's `ended` is superseded).
- **Private profile visibility to organisers**: not visible by default (decided).
- **Event URL scheme**: not needed here; `events` carries a unique slug, with the path/subdomain choice deferred.
- **Booth staff eligibility**: deferred; `sponsor_memberships` only enforces that members are event attendees.

## Non-goals

- Sign-in flows, OTP, Google auth and MFA enrolment UI (`add-auth-sign-in`).
- Label system and per-event label overrides.
- Offline storage and sync (Dexie, outbox).
- Sessions, speakers, sponsors content, polls, notifications.
- Event templates, imports and Salesforce integration.
- Event URL routing.
- Monorepo scaffold and CI (done directly beforehand).
