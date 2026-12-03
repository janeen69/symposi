// Label keys for authentication messages, with English defaults. There is no hard-coded
// attendee-facing text in code: callers show the key's label (organiser-overridable per
// event once the label system exists). Keep this in step with the specs: a unit test fails
// if a spec mentions an `auth.*` key that is not defined here.
export const AUTH_LABELS = {
  'auth.error.generic': 'Something went wrong. Please try again.',
  'auth.error.not_signed_in': 'You need to sign in to continue.',
  'auth.error.email_invalid': 'Enter a valid email address.',
  'auth.error.code_invalid': 'That code is not valid or has expired. Check it and try again.',
  'auth.error.code_expired': 'That code has expired. Request a new one.',
  'auth.error.too_many_requests': 'Too many requests. Please wait a minute and try again.',
  'auth.error.too_many_attempts': 'Too many wrong attempts. Request a new code.',
  'auth.error.email_send_failed': 'We could not send the email. Please try again shortly.',
  'auth.error.mfa_code_invalid': 'That authenticator code is not valid. Try again.',
  'auth.mfa.challenge_required': 'Enter the code from your authenticator app to continue.',
  'auth.mfa.enrol_required': 'Set up an authenticator app to manage events.',
} as const;

export type AuthLabelKey = keyof typeof AUTH_LABELS;
export const AUTH_LABEL_KEYS = Object.keys(AUTH_LABELS) as AuthLabelKey[];
export const isAuthLabelKey = (value: unknown): value is AuthLabelKey =>
  typeof value === 'string' && value in AUTH_LABELS;
