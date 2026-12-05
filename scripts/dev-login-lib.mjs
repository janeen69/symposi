// Pure helpers for scripts/dev-login.mjs (kept separate so they can be unit tested).
import { createHmac } from 'node:crypto';

/** Public, development-only TOTP secret of the demo organiser. Keep in step with supabase/seed.sql. */
export const DEV_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

export const PERSONAS = {
  attendee: { email: 'demo-attendee@example.test', factor: false },
  organiser: { email: 'demo-organiser@example.test', factor: true },
};

/** Throws unless `url` points at this machine. The helper must never talk to a hosted project. */
export function assertLoopback(url, what) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error(`${what} is not a valid URL: ${url}`);
  }
  if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)) {
    throw new Error(`${what} (${host}) is not a loopback address. dev:login only works against the local stack.`);
  }
}

/** A persona name or a demo email resolves to a persona; anything else is refused. */
export function resolvePersona(arg) {
  const key = (arg ?? '').trim().toLowerCase();
  const byName = PERSONAS[key];
  if (byName) return { name: key, ...byName };
  const entry = Object.entries(PERSONAS).find(([, p]) => p.email === key);
  if (entry) return { name: entry[0], ...entry[1] };
  throw new Error(`Unknown persona "${arg ?? ''}". Use one of: ${Object.keys(PERSONAS).join(', ')} (or their demo email).`);
}

function base32Decode(input) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of input.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** RFC 6238 code (SHA-1, 6 digits, 30 s) for `secret`; `nowMs` is injectable for tests. */
export function totp(secret, nowMs = Date.now(), stepOffset = 0) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(Math.floor(nowMs / 1000 / 30) + stepOffset));
  const mac = createHmac('sha1', base32Decode(secret)).update(message).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** supabase-js's default storage key: `sb-<first label of the host>-auth-token`. */
export function storageKeyFor(supabaseUrl) {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
}
