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

---

# Addendum: authentication (change `add-auth-sign-in`)

`supabase/config.jsonc` only configures the **local** stack. Everything below must be set on each
hosted project (dashboard, CLI or the platform's provisioning), because hosted Auth ignores the file.

## Hosted Auth settings (Authentication, Providers and Settings)

| Setting | Value | Why |
|---|---|---|
| Email provider | enabled | email code sign-in |
| **Confirm email** | **ON** | If off, a new user is confirmed the moment a code is *requested*, so the primary email is marked verified (and email-only memberships link) before anyone proved they own it. Never turn it off. |
| Email OTP length | 8 | Auth limits wrong codes per IP, not per code |
| Email OTP expiry | 600 seconds | 10-minute codes |
| Minimum interval between emails | 60 seconds | one code per address per minute |
| Email templates, *Confirm signup* and *Magic link* | content of `supabase/templates/email-code.html` (code via `{{ .Token }}`, no link) | links open in Safari, not the installed iOS PWA |
| Google provider | enabled; client id and secret from Google Cloud; redirect URL `https://<project>.supabase.co/auth/v1/callback` | Google sign-in |
| Site URL and redirect URLs | each app's real origin(s) | OAuth return |
| MFA, TOTP | enrol **and** verify enabled; max enrolled factors 3 | organiser MFA |
| Allow new users to sign up | on | access comes only from memberships |

Passwords are not offered by the apps. Supabase cannot disable password sign-up per project, so an API
caller could create a password account; it stays unusable until the emailed code proves the address.

## Function secrets and deployment

Set once per project and deploy the two functions (both require a user JWT):

```
supabase secrets set EMAIL_CODE_PEPPER=<long random string> RESEND_API_KEY=<key> MAIL_FROM="Symposi <no-reply@your-domain>"
supabase functions deploy request-email-verification confirm-email-verification
```

Rotating `EMAIL_CODE_PEPPER` only voids open verification challenges. The functions use the project's
database URL (injected by Supabase); they never need the service key.

## Email sending limits

- Auth's `email_sent` limit is **project-wide**, so one abuser can exhaust it for everyone. Using a custom SMTP provider for Auth (for example Resend SMTP) lifts the low default of 2 per hour; set it to a sensible number for event days.
- Many attendees on one venue network share an IP, which per-IP limits count together. Watch the sign-in and verification limits during a live event.

## Organiser MFA

- Organisers must enrol TOTP before they can reach AAL2; the apps send them to enrol when `mfaStep` says so.
- **Lost authenticator:** only the platform can reset it. A platform admin, after verifying the person out of band, removes the factor with the Auth admin API (`auth.admin.mfa.deleteFactor({ id, userId })`) and records who did it and why. The person then enrols a new factor. Organisers cannot remove a factor from an AAL1 session.
- Service-admin sign-in and MFA enforcement for `apps/platform` are the platform repo's job: same stack, same `@symposi/auth` package, with its own policies requiring AAL2.

## Verify on hosted staging (cannot be tested locally)

The local Auth server does not enforce per-IP rate limits (the platform sets the rate-limit header; the local stack does not), so two integration tests are skipped. Before relying on them, on a hosted staging project:

1. Send 35 wrong 8-digit codes to `/auth/v1/verify` for one address from one machine. Expect `429` well before the 35th. If every response is `403`, the limit is not active.
2. For a user with a TOTP factor, submit 40 wrong codes with `mfa.challengeAndVerify`. Expect throttling (`429`). TOTP codes have only 6 digits, so unthrottled guessing is a real risk.
3. If either limit is too weak, plan a follow-up change: an Auth MFA verification-attempt hook for a per-user lockout (a function plus an attempt table).

---

# Addendum: app shells (change `add-app-shell-and-sign-in`)

- **Event URLs are `/e/{slug}`** in both apps (path-based, one origin per app). Give every event a slug that
  does not change once published: it is in links people have saved and, after sign-in, in the return address.
  `events.slug` is unique per organisation only. If two organisations use one slug, a person who can read both
  gets a chooser and the apps use `?org=<organisation id>` to tell them apart. **Prefer globally unique slugs** when provisioning, to avoid that screen.
- **Auth redirect allow-list** (Authentication, URL configuration): each app's origin, for the Google return
  (`https://<attendee-origin>/` and `https://<manage-origin>/`). The apps keep the intended in-app address in
  `sessionStorage` before the Google redirect, so no `/e/...` path is needed in the allow-list.
- **Invitations:** send organisers to `https://<manage-origin>/e/<slug>`. They sign in, enrol an authenticator
  the first time, and land there. Send attendees to `https://<attendee-origin>/e/<slug>`.
- **What the shells show is a hint, not access.** The apps use a person's own memberships only to choose a
  screen (organiser or no-access, read-only notice for viewers). Revoking a membership takes effect at the
  database at once; the app stops showing the event on its next load.
- **Event branding in this change** is the two colours (`primary_colour`, `accent_colour`) and the name. Logos and
  banners need a Storage bucket that does not exist yet.
