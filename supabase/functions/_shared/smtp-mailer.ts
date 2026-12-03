// Local development only: a minimal SMTP client for the Supabase stack's Mailpit (no TLS,
// no auth). Written against Deno.connect rather than nodemailer, whose DNS lookups are not
// supported by the Edge runtime. Hosted environments use ResendMailer instead.
import type { Mail, Mailer } from './mail.ts';

const addressOf = (from: string) => from.match(/<([^>]+)>/)?.[1] ?? from;
const noBreaks = (value: string, what: string) => {
  if (/[\r\n]/.test(value)) throw new Error(`${what} must not contain line breaks`);
  return value;
};

export class SmtpMailer implements Mailer {
  constructor(private readonly host: string, private readonly port: number, private readonly from: string) {}

  async send(mail: Mail): Promise<void> {
    const to = noBreaks(mail.to, 'recipient');
    const subject = noBreaks(mail.subject, 'subject');
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const conn = await Deno.connect({ hostname: this.host, port: this.port });
    const chunk = new Uint8Array(4096);

    // Reads one full (possibly multi-line) SMTP reply and checks its status code.
    const expect = async (code: number) => {
      let text = '';
      for (;;) {
        const n = await conn.read(chunk);
        if (n === null) throw new Error('SMTP connection closed');
        text += decoder.decode(chunk.subarray(0, n));
        const last = text.split('\r\n').filter(Boolean).pop() ?? '';
        if (/^\d{3} /.test(last)) {
          if (!last.startsWith(String(code))) throw new Error(`SMTP expected ${code}, got ${last.slice(0, 3)}`);
          return;
        }
      }
    };
    const command = async (line: string, code: number) => {
      await conn.write(encoder.encode(line + '\r\n'));
      await expect(code);
    };

    try {
      await expect(220);
      await command('EHLO symposi.local', 250);
      await command(`MAIL FROM:<${addressOf(this.from)}>`, 250);
      await command(`RCPT TO:<${to}>`, 250);
      await command('DATA', 354);
      const boundary = `b-${crypto.randomUUID()}`;
      const body = [
        `From: ${this.from}`,
        `To: ${to}`,
        `Subject: ${subject}`,
        'MIME-Version: 1.0',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        'Content-Type: text/plain; charset=utf-8',
        '',
        mail.text,
        `--${boundary}`,
        'Content-Type: text/html; charset=utf-8',
        '',
        mail.html ?? mail.text,
        `--${boundary}--`,
      ].join('\r\n');
      // Dot-stuffing: a line starting with "." would end the message early.
      await conn.write(encoder.encode(body.replace(/^\./gm, '..') + '\r\n.\r\n'));
      await expect(250);
      await command('QUIT', 221);
    } finally {
      try { conn.close(); } catch { /* already closed */ }
    }
  }
}
