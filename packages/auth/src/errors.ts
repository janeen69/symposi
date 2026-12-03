import { AUTH_LABELS, type AuthLabelKey, isAuthLabelKey } from '@symposi/domain';

export type Result<T> = { ok: true; value: T } | { ok: false; labelKey: AuthLabelKey; code?: string };

/**
 * Supabase Auth error codes mapped to label keys. Auth reports a wrong and an expired
 * sign-in code identically (`otp_expired`), so both map to `auth.error.code_invalid`.
 * Codes not listed fall back to `auth.error.generic`.
 */
export const ERROR_CODE_LABELS: Record<string, AuthLabelKey> = {
  otp_expired: 'auth.error.code_invalid',
  otp_disabled: 'auth.error.code_invalid',
  over_email_send_rate_limit: 'auth.error.too_many_requests',
  over_request_rate_limit: 'auth.error.too_many_requests',
  over_sms_send_rate_limit: 'auth.error.too_many_requests',
  email_address_invalid: 'auth.error.email_invalid',
  validation_failed: 'auth.error.email_invalid',
  mfa_verification_failed: 'auth.error.mfa_code_invalid',
  mfa_challenge_expired: 'auth.error.mfa_code_invalid',
  session_not_found: 'auth.error.not_signed_in',
  refresh_token_not_found: 'auth.error.not_signed_in',
  session_expired: 'auth.error.not_signed_in',
  not_authenticated: 'auth.error.not_signed_in',
};

export type ErrorLike = { code?: string | number; error_code?: string; error?: string; status?: number; message?: string } | null | undefined;

/** Maps an Auth error, or the `{ error }` body of our Edge Functions, to a label key. */
export function toLabelKey(err: ErrorLike): AuthLabelKey {
  if (!err) return 'auth.error.generic';
  // Our Edge Functions answer { error: 'auth.error.…' } already.
  if (isAuthLabelKey(err.error)) return err.error;
  const code = typeof err.error_code === 'string' ? err.error_code : typeof err.code === 'string' ? err.code : undefined;
  if (code && ERROR_CODE_LABELS[code]) return ERROR_CODE_LABELS[code];
  if (err.status === 429) return 'auth.error.too_many_requests';
  if (err.status === 401) return 'auth.error.not_signed_in';
  return 'auth.error.generic';
}

export const fail = (err: ErrorLike): Result<never> => ({
  ok: false,
  labelKey: toLabelKey(err),
  code: err && typeof (err.error_code ?? err.code) === 'string' ? String(err.error_code ?? err.code) : undefined,
});

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

/** The English default for a key (until the label system overrides it). */
export const defaultLabel = (key: AuthLabelKey): string => AUTH_LABELS[key];
