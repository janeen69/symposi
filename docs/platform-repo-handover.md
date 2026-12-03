# Handover: what the private platform repo must do

Audience: engineers building `apps/platform` (service admin) in the private repo.
Source: change `add-tenancy-and-identity-core`. Details: `packages/db/CLAUDE.md` and `openspec/specs/`.

## Ground rules

- Organisations, events and organiser access are created **only** by privileged server code
  (Edge Functions or the platform backend). No policy lets an organiser or attendee create or delete an
  organisation or event, so end-user clients cannot do these operations at all.
- Privileged code runs with a server-side connection or the service key. That is only allowed in
  `supabase/functions` (core repo) and the platform backend. It bypasses RLS, so **re-check the caller is a
  platform admin** (from the `platform` schema) before doing anything below.
- Do not create tables in the core schema. Platform-only data goes in the `platform` schema, migrated after this repo's migrations.
- Consume `packages/domain` (role, status and sponsor-role constants) as a versioned dependency; do not copy the lists.

## Privileged operations the platform must provide

| # | Operation | How | Notes |
|---|---|---|---|
| 1 | Create an organisation | insert into `organisations` (`slug` unique, `name`) | A trigger adds the six default attendee types. |
| 2 | Create an event | insert into `events` (`organisation_id`, `slug` unique per organisation, `name`, `start_date`, `end_date`, `timezone` as IANA name) | Starts as `draft`. Branding fields are optional and are organiser-editable afterwards. |
| 3 | Grant an organiser owner | insert into `event_memberships` with `roles = {organiser_owner}` and the event's `organisation_id` | Use `user_id` for an existing account, or `email` (lower case) for someone with no account yet. Organisers need MFA (AAL2) to use the role; the platform should require enrolment. |
| 4 | Ensure every published or live event has an owner | add the new owner **before** removing the old one | The database rejects removing or demoting the last linked owner of a published or live event. |
| 5 | Change event status | update `events.status` (`draft`, `published`, `live`, `archived`) | Organiser owners can also do this; editors and viewers cannot. Archived events disappear for attendees and speakers, not organisers. |
| 6 | Add other organisers or members | insert into `event_memberships` | Organiser owners and editors can manage attendee/speaker rows from `apps/manage`; only owners can grant organiser roles. |
| 7 | Verify an additional email address | after the platform has proven ownership (for example a code sent by email), set `user_emails.verified_at` | Setting it links any email-only memberships matching that address, in the same transaction. Clients cannot set it. The proof flow is not in this change; it is planned in `add-auth-sign-in`. |
| 8 | Remove an event or organisation | delete the row | Events cascade to memberships and sponsors. Organisations with events are protected from deletion (`restrict`); delete or archive events first. |
| 9 | Delete a user account | delete from `auth.users` | Profile, private fields and email rows are removed; event memberships are kept but anonymised (user id and email cleared, `anonymised_at` set); sponsor memberships are removed. |

## Things the platform can rely on

- Profile rows (`profiles`, `profile_private`) and the primary `user_emails` row are created automatically when an auth user is created. The primary email is verified at once if the provider confirmed it, which also links any matching email-only memberships.
- Private profile fields are not visible to organisers or anyone else; do not build a platform feature that assumes otherwise without a spec change.
- `service_role` is never used in this repo outside `supabase/functions` (`npm run check:service-role`).

## Not provided by this change

Sign-in and MFA enrolment flows, email proof of ownership, event URL scheme, sponsor content, billing.
