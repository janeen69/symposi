// POST { email } with a user JWT. Sends a 6-digit code to an unverified address on the
// caller's own account. See openspec/specs/identity/email-verification.
import { CODE_TTL_MS, decideRequest, generateCode, hashCode } from '../_shared/email-code.ts';
import { connect } from '../_shared/db.ts';
import { authenticate, corsHeaders, json, normaliseEmail } from '../_shared/http.ts';
import { createMailer } from '../_shared/mailer.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const auth = await authenticate(req);
  if (auth instanceof Response) return auth;
  const { user, userClient } = auth;

  const email = normaliseEmail((await req.json().catch(() => ({})))?.email);
  if (!email) return json(400, { error: 'invalid_request' });

  // Ownership check through the user's own token: RLS only returns THEIR rows, so another
  // account's address looks exactly like an unknown one (no oracle).
  const { data: row, error: readError } = await userClient.from('user_emails').select('id, verified_at').eq('email', email).maybeSingle();
  if (readError) return json(500, { error: 'server_error' });
  if (!row) return json(200, { status: 'sent' });
  if (row.verified_at) return json(200, { status: 'already_verified' });

  const sql = connect();
  try {
    const challengeId = crypto.randomUUID();
    const code = generateCode();
    const codeHash = await hashCode(Deno.env.get('EMAIL_CODE_PEPPER') ?? '', challengeId, code);

    const created = await sql.begin(async (tx) => {
      // Serialise this user's requests so two concurrent ones cannot both pass the limits.
      await tx`select pg_advisory_xact_lock(hashtext(${user.id}))`;
      const recent = await tx<{ email: string; t: number }[]>`
        select email, extract(epoch from created_at) * 1000 as t
        from public.email_verification_challenges
        where user_id = ${user.id} and created_at > now() - interval '1 hour'`;
      const decision = decideRequest(
        Date.now(),
        recent.map((r) => Number(r.t)),
        recent.filter((r) => r.email === email).map((r) => Number(r.t)),
      );
      if (!decision.allowed) return false;
      await tx`update public.email_verification_challenges set voided_at = now()
               where user_id = ${user.id} and email = ${email} and voided_at is null and consumed_at is null`;
      await tx`insert into public.email_verification_challenges (id, user_id, email, code_hash, expires_at)
               values (${challengeId}, ${user.id}, ${email}, ${codeHash}, ${new Date(Date.now() + CODE_TTL_MS)})`;
      return true;
    });
    if (!created) return json(429, { error: 'auth.error.too_many_requests' });

    try {
      await createMailer({
        RESEND_API_KEY: Deno.env.get('RESEND_API_KEY') ?? undefined,
        MAIL_FROM: Deno.env.get('MAIL_FROM') ?? undefined,
        SMTP_HOST: Deno.env.get('SMTP_HOST') ?? undefined,
        SMTP_PORT: Deno.env.get('SMTP_PORT') ?? undefined,
      }).send({
        to: email,
        subject: 'Your verification code',
        text: `Your verification code is ${code}. It expires in 10 minutes. If you did not ask for it, you can ignore this email.`,
        html: `<p>Your verification code is</p><p style="font-size:24px;letter-spacing:4px;font-weight:bold">${code}</p><p>It expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>`,
      });
    } catch (err) {
      // Never log the address or the code.
      console.error('request-email-verification: send failed', err instanceof Error ? err.message : 'unknown');
      await sql`update public.email_verification_challenges set voided_at = now() where id = ${challengeId}`;
      return json(502, { error: 'auth.error.email_send_failed' });
    }
    return json(200, { status: 'sent' });
  } catch (err) {
    console.error('request-email-verification: failed', err instanceof Error ? err.name : 'unknown');
    return json(500, { error: 'server_error' });
  } finally {
    await sql.end();
  }
});
