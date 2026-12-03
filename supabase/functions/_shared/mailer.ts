// One interface for sending the verification email. Hosted environments use the Resend
// API (RESEND_API_KEY); local development uses plain SMTP to the stack's Mailpit. A later
// change can swap providers here without touching the functions. (Static imports on
// purpose: the Edge bundler only includes statically imported files.)
import type { Mail, Mailer } from './mail.ts';
import { ResendMailer } from './resend-mailer.ts';
import { SmtpMailer } from './smtp-mailer.ts';

export type { Mail, Mailer };

export type MailerEnv = {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
};

/** Resend when a key is configured, otherwise SMTP (Mailpit in local development). */
export function createMailer(env: MailerEnv): Mailer {
  const from = env.MAIL_FROM ?? 'Symposi <no-reply@localhost>';
  if (env.RESEND_API_KEY) return new ResendMailer(env.RESEND_API_KEY, from);
  // Mailpit's SMTP port on the Supabase stack's Docker network.
  return new SmtpMailer(env.SMTP_HOST ?? 'supabase_inbucket_symposi-public', Number(env.SMTP_PORT ?? 1025), from);
}
