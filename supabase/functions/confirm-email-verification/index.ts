// POST { email, code } with a user JWT. Verifies an address on the caller's own account.
// Setting verified_at fires the database trigger that links email-only memberships.
import { challengeStatus, hashCode, safeEqual } from '../_shared/email-code.ts';
import { connect } from '../_shared/db.ts';
import { authenticate, corsHeaders, json, normaliseEmail } from '../_shared/http.ts';

type Outcome = { status: number; body: Record<string, unknown> };
const invalid: Outcome = { status: 400, body: { error: 'auth.error.code_invalid' } };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { user, userClient } = auth;

  const body = await req.json().catch(() => ({}));
  const email = normaliseEmail(body?.email);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!email || !/^\d{6}$/.test(code)) return json(400, { error: 'invalid_request' });

  // Same ownership read as the request function. A foreign or unknown address gets the
  // same answer as a wrong code and consumes no attempts.
  const { data: row, error: readError } = await userClient.from('user_emails').select('id, verified_at').eq('email', email).maybeSingle();
  if (readError) return json(500, { error: 'server_error' });
  if (!row) return json(invalid.status, invalid.body);
  if (row.verified_at) return json(200, { status: 'already_verified' });

  const sql = connect();
  try {
    const outcome: Outcome = await sql.begin(async (tx) => {
      const [challenge] = await tx<{ id: string; code_hash: string; attempts: number; expires_at: Date; consumed_at: Date | null; voided_at: Date | null }[]>`
        select id, code_hash, attempts, expires_at, consumed_at, voided_at
        from public.email_verification_challenges
        where user_id = ${user.id} and email = ${email}
        order by created_at desc limit 1
        for update`;
      if (!challenge) return invalid;

      const status = challengeStatus(Date.now(), {
        attempts: challenge.attempts,
        expiresAt: challenge.expires_at.getTime(),
        consumedAt: challenge.consumed_at?.getTime() ?? null,
        voidedAt: challenge.voided_at?.getTime() ?? null,
      });
      if (status === 'expired') return { status: 400, body: { error: 'auth.error.code_expired' } };
      if (status === 'locked') return { status: 429, body: { error: 'auth.error.too_many_attempts' } };
      if (status !== 'open') return invalid;

      // Count the attempt first and commit it whatever the result, so a wrong code is never free.
      await tx`update public.email_verification_challenges set attempts = attempts + 1 where id = ${challenge.id} and attempts < 5`;

      const expected = await hashCode(Deno.env.get('EMAIL_CODE_PEPPER') ?? '', challenge.id, code);
      if (!safeEqual(expected, challenge.code_hash)) return invalid;

      await tx`update public.email_verification_challenges set consumed_at = now() where id = ${challenge.id}`;
      await tx`update public.user_emails set verified_at = now() where user_id = ${user.id} and email = ${email} and verified_at is null`;
      return { status: 200, body: { status: 'verified' } };
    });
    return json(outcome.status, outcome.body);
  } catch (err) {
    console.error('confirm-email-verification: failed', err instanceof Error ? err.name : 'unknown');
    return json(500, { error: 'server_error' });
  } finally {
    await sql.end();
  }
});
