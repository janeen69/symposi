// Pure helpers for the secondary-email verification flow. No Deno or Node globals beyond
// Web Crypto, so they run in the Edge runtime and in `npm run test:unit` alike.

export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const MAX_REQUESTS_PER_HOUR = 5;
export const MIN_INTERVAL_PER_ADDRESS_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Uniformly random numeric code (rejection sampling, so no modulo bias). */
export function generateCode(length: number = CODE_LENGTH): string {
  const limit = 256 - (256 % 10); // largest multiple of 10 below 256
  let out = '';
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b < limit && out.length < length) out += String(b % 10);
    }
  }
  return out;
}

const toHex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Keyed hash of `challengeId:code`. The code is never stored, only this value. */
export async function hashCode(pepper: string, challengeId: string, code: string): Promise<string> {
  if (!pepper) throw new Error('EMAIL_CODE_PEPPER is not set');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${challengeId}:${code}`)));
}

/** Constant-time string comparison (length difference is not secret: both are hex digests). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type RequestDecision = { allowed: true } | { allowed: false; reason: 'too_many_requests' };

/**
 * Request limits: at most MAX_REQUESTS_PER_HOUR challenges per account in the last hour,
 * and at most one per address per MIN_INTERVAL_PER_ADDRESS_MS.
 * `userRequestTimes`: creation times (ms) of the account's challenges; `addressRequestTimes`: those for this address.
 */
export function decideRequest(now: number, userRequestTimes: number[], addressRequestTimes: number[]): RequestDecision {
  const inLastHour = userRequestTimes.filter((t) => now - t < HOUR_MS).length;
  if (inLastHour >= MAX_REQUESTS_PER_HOUR) return { allowed: false, reason: 'too_many_requests' };
  const latest = addressRequestTimes.length ? Math.max(...addressRequestTimes) : null;
  if (latest !== null && now - latest < MIN_INTERVAL_PER_ADDRESS_MS) return { allowed: false, reason: 'too_many_requests' };
  return { allowed: true };
}

export type ChallengeState = {
  attempts: number;
  expiresAt: number;
  consumedAt: number | null;
  voidedAt: number | null;
};

export type ChallengeStatus = 'open' | 'expired' | 'consumed' | 'voided' | 'locked';

/** Why a challenge can or cannot be used right now. Checked in this order. */
export function challengeStatus(now: number, c: ChallengeState): ChallengeStatus {
  if (c.consumedAt !== null) return 'consumed';
  if (c.voidedAt !== null) return 'voided';
  if (now >= c.expiresAt) return 'expired';
  if (c.attempts >= MAX_ATTEMPTS) return 'locked';
  return 'open';
}
