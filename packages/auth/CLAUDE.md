# packages/auth

Framework-agnostic client for sign-in, MFA and secondary-email verification. No Angular here:
apps wrap it in services and guards. Specs: `openspec/specs/identity/` (`sign-in`,
`multi-factor-auth`, `email-verification`). **Nothing in this package authorises anything.** The
database decides every request through RLS and the AAL2 checks.

## Using it

```ts
import { createClient } from '@supabase/supabase-js';
import { AuthClient, mfaStep, roleHints } from '@symposi/auth';

const supabase = createClient(url, anonKey, { auth: { storage } });     // browser: localStorage by default
const auth = new AuthClient(supabase, { storage });                      // pass the SAME storage
```

| Need | Call |
|---|---|
| Email code sign-in | `requestEmailCode(email)` then `verifyEmailCode(email, code)` (8 digits, 10 minutes) |
| Google | `signInWithGoogle(redirectTo)` (PKCE redirect) |
| Start-up state, works offline | `getStoredSession()` returns `{ session, expired }` with no network call |
| Refresh once online | `getSession()` |
| Sign out | `signOut()` revokes this session's refresh token and clears storage |
| Organiser MFA | `enrolTotp()` then `verifyTotp(factorId, code)`; the same `verifyTotp` is the sign-in challenge |
| What to show an organiser | `mfaStep(true, assurance)` returns `none`, `challenge` or `enrol` with a label key |
| Extra email address | add a row to `user_emails` (via `packages/data-access`), then `requestSecondaryEmailCode(email)` and `confirmSecondaryEmail(email, code)` |

Every method returns `Result<T>`: `{ ok: true, value }` or `{ ok: false, labelKey }`. Show the label
for the key (`AUTH_LABELS` in `packages/domain`, overridable per event later); never show raw errors
and never hard-code messages.

## Rules that are easy to get wrong

- **Offline:** supabase-js's `getSession()` returns `null` offline once the access token has expired,
  even though the session is stored. Use `getStoredSession()` to decide "signed in", make no data
  requests while `expired` is true, and call `getSession()` when the network returns.
- **Role helpers are display hints only** (`roleHints`, `mfaStep`). They must never gate data or actions.
- **Sign-in codes:** Auth reports a wrong and an expired code identically, so both give `auth.error.code_invalid`.
- **Secondary-email codes** are our own (6 digits, 5 attempts, 5 requests per hour, one per address per minute) and have separate keys.
- New auth messages: add the key and English default to `packages/domain/src/labels/auth.ts`; a test fails if a spec mentions an `auth.*` key that is not defined.

## Local setup

1. `cp supabase/.env.example supabase/.env` (Google placeholders so the stack starts) and `cp supabase/functions/.env.example supabase/functions/.env` (code-hash pepper). Both are gitignored; never commit real values.
2. `npm run db:start` (needs Docker), then in a second terminal `npx supabase functions serve`.
3. Sign-in emails show in Mailpit at http://127.0.0.1:54324. Real Google sign-in needs real credentials in `supabase/.env`.

Secrets: `EMAIL_CODE_PEPPER` and (hosted) `RESEND_API_KEY`, `MAIL_FROM` for the functions; Google client id and secret for Auth. Hosted values are set with `supabase secrets set` and in the Auth dashboard (see `docs/platform-repo-handover.md`).

## Tests

- `npm run test:unit`: this package with a fake client, label mapping, the spec drift guard.
- `npm run test:integration`: real stack, Mailpit and Edge Functions (needs steps 1 and 2 above). Two scenarios are skipped on purpose because the local Auth server does not enforce per-IP rate limits (sign-in code attempts, TOTP attempts); check them on hosted staging.

## Known limits

- The Google handshake cannot be automated; only the redirect is tested.
- Supabase cannot disable password sign-up per project; an API caller can create a password account but it is unusable until the emailed code proves the address, and organiser access still needs AAL2.
- Auth's `email_sent` limit is project-wide, so it can be exhausted by one abuser (raise it in the hosted dashboard).
