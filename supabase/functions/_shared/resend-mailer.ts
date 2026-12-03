import type { Mail, Mailer } from './mail.ts';

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number }>;

/** Sends through the Resend HTTP API. `fetchFn` is injectable for tests. */
export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchFn: FetchLike = fetch as unknown as FetchLike,
  ) {}

  async send(mail: Mail): Promise<void> {
    const res = await this.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
    });
    // Status only: never put the key, the address or the code in an error message.
    if (!res.ok) throw new Error(`Resend responded ${res.status}`);
  }
}
