// Integration-test harness. Runs against the LOCAL Supabase stack:
//   npx supabase start && npx supabase functions serve      (second one in another terminal)
//   npm run test:integration
// It reads one-time codes from Mailpit, and uses the service key and a direct database
// connection ONLY for test setup and inspection (never as the thing under test).
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { AuthClient } from '@symposi/auth';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import WebSocket from 'ws';

export type Stack = { apiUrl: string; anonKey: string; serviceKey: string; dbUrl: string; mailUrl: string };

let cachedStack: Stack | undefined;
export function stack(): Stack {
  if (cachedStack) return cachedStack;
  const status = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  cachedStack = {
    apiUrl: status.API_URL,
    anonKey: status.ANON_KEY ?? status.PUBLISHABLE_KEY,
    serviceKey: status.SERVICE_ROLE_KEY ?? status.SECRET_KEY,
    dbUrl: status.DB_URL,
    mailUrl: status.MAILPIT_URL ?? 'http://127.0.0.1:54324',
  };
  return cachedStack;
}

export const sql = postgres(stack().dbUrl, { max: 3, onnotice: () => {} });

/** Fails fast with instructions if the stack or the functions are not running. */
export async function preflight() {
  const { apiUrl, mailUrl } = stack();
  const probe = async (url: string, what: string, init?: RequestInit) => {
    try {
      await fetch(url, { ...init, signal: AbortSignal.timeout(5000) });
    } catch {
      throw new Error(`${what} is not reachable at ${url}. Start it first (see tests/integration/harness.ts).`);
    }
  };
  await probe(`${apiUrl}/auth/v1/health`, 'Supabase Auth');
  await probe(`${mailUrl}/api/v1/messages`, 'Mailpit');
  await probe(`${apiUrl}/functions/v1/request-email-verification`, 'The Edge Functions (npx supabase functions serve)', { method: 'OPTIONS' });
}

export const uniqueEmail = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}@example.test`;

export function clientFor(options: { storage?: Storage; accessToken?: string } = {}): SupabaseClient {
  const { apiUrl, anonKey } = stack();
  return createClient(apiUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: !!options.storage, detectSessionInUrl: false, storage: options.storage as never },
    global: options.accessToken ? { headers: { Authorization: `Bearer ${options.accessToken}` } } : undefined,
    // Node 20 has no native WebSocket (browsers do); supabase-js's realtime module needs one.
    realtime: { transport: WebSocket as never },
  });
}

export const adminClient = () => createClient(stack().apiUrl, stack().serviceKey, { auth: { autoRefreshToken: false, persistSession: false }, realtime: { transport: WebSocket as never } });

/** In-memory storage, so a test can "restart the app" by building a second client on it. */
export function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  } as Storage;
}

// ---- Mailpit -----------------------------------------------------------------------

type MailMessage = { subject: string; text: string; html: string };

export async function mailCount(to: string): Promise<number> {
  const res = await fetch(`${stack().mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  return (await res.json()).messages_count ?? 0;
}

/** Waits for a message to `to` beyond the `before` already seen, and returns the newest. */
export async function waitForMail(to: string, before = 0, timeoutMs = 15000): Promise<MailMessage> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${stack().mailUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    const body = await res.json();
    if ((body.messages_count ?? 0) > before) {
      const detail = await (await fetch(`${stack().mailUrl}/api/v1/message/${body.messages[0].ID}`)).json();
      return { subject: detail.Subject, text: detail.Text ?? '', html: detail.HTML ?? '' };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email to ${to} within ${timeoutMs}ms`);
}

export function signInCode(mail: MailMessage): string {
  const m = mail.html.match(/letter-spacing[^>]*>\s*(\d{8})\s*</);
  if (!m) throw new Error('no 8-digit sign-in code in the email');
  return m[1];
}

export function verificationCode(mail: MailMessage): string {
  const m = mail.text.match(/code is (\d{6})/);
  if (!m) throw new Error('no 6-digit verification code in the email');
  return m[1];
}

// ---- people and fixtures -------------------------------------------------------------

const createdUsers: string[] = [];
const createdOrgs: string[] = [];

export function claims(session: Session): Record<string, unknown> {
  return JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url').toString());
}

export type Person = { email: string; userId: string; session: Session; supabase: SupabaseClient; auth: AuthClient };

/** Signs a person up (or in) through the real flow: request a code, read it from Mailpit, enter it. */
export async function signInWithCode(email = uniqueEmail('person')): Promise<Person> {
  const supabase = clientFor();
  const auth = new AuthClient(supabase);
  const before = await mailCount(email);
  const requested = await auth.requestEmailCode(email);
  if (!requested.ok) throw new Error(`requestEmailCode failed: ${requested.labelKey}`);
  const code = signInCode(await waitForMail(email, before));
  const verified = await auth.verifyEmailCode(email, code);
  if (!verified.ok) throw new Error(`verifyEmailCode failed: ${verified.labelKey}`);
  createdUsers.push(verified.value.user.id);
  return { email, userId: verified.value.user.id, session: verified.value, supabase, auth };
}

export async function makeEvent(status = 'live') {
  const orgId = randomUUID();
  const eventId = randomUUID();
  await sql`insert into public.organisations (id, slug, name) values (${orgId}, ${'org-' + orgId.slice(0, 8)}, 'Test org')`;
  await sql`insert into public.events (id, organisation_id, slug, name, status, start_date, end_date, timezone)
            values (${eventId}, ${orgId}, ${'ev-' + eventId.slice(0, 8)}, 'Test event', ${status}, '2027-01-01', '2027-01-02', 'UTC')`;
  createdOrgs.push(orgId);
  return { orgId, eventId };
}

/** A second event in an existing organisation (a "sibling"). */
export async function makeEventIn(orgId: string, status = 'live') {
  const eventId = randomUUID();
  await sql`insert into public.events (id, organisation_id, slug, name, status, start_date, end_date, timezone)
            values (${eventId}, ${orgId}, ${'ev-' + eventId.slice(0, 8)}, 'Sibling event', ${status}, '2027-01-01', '2027-01-02', 'UTC')`;
  return { orgId, eventId };
}

export async function addMembership(orgId: string, eventId: string, who: { userId: string } | { email: string }, roles: string[]) {
  const userId = 'userId' in who ? who.userId : null;
  const email = 'email' in who ? who.email : null;
  await sql`insert into public.event_memberships (organisation_id, event_id, user_id, email, roles) values (${orgId}, ${eventId}, ${userId}, ${email}, ${roles})`;
}

/** Makes the stored sign-in code look 20 minutes old. Auth checks the *_sent_at column on the user row. */
export async function ageSignInCode(email: string) {
  await sql`update auth.users set confirmation_sent_at = now() - interval '20 minutes', recovery_sent_at = now() - interval '20 minutes' where email = ${email}`;
}

export function track(userId: string) {
  createdUsers.push(userId);
}

export async function cleanup() {
  if (createdUsers.length) await sql`delete from auth.users where id = any(${createdUsers}::uuid[])`;
  if (createdOrgs.length) {
    await sql`delete from public.events where organisation_id = any(${createdOrgs}::uuid[])`;
    await sql`delete from public.organisations where id = any(${createdOrgs}::uuid[])`;
  }
  await sql.end({ timeout: 2 });
}

// ---- TOTP (RFC 6238) -----------------------------------------------------------------

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of input.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** The 6-digit code an authenticator app would show for `secret`, `stepOffset` 30-second steps from now. */
export function totp(secret: string, stepOffset = 0): string {
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', base32Decode(secret)).update(message).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** A brand-new AAL1 session for someone who already exists (skips the 60 second code interval). */
export async function signInAgain(email: string): Promise<Person> {
  await ageSignInCode(email);
  return signInWithCode(email);
}

// ---- label-oriented people ----------------------------------------------------------

/** Someone with `roles` in the event, signed in at AAL1 (no MFA). */
export async function memberOf(orgId: string, eventId: string, roles: string[]): Promise<Person> {
  const person = await signInWithCode();
  await addMembership(orgId, eventId, { userId: person.userId }, roles);
  return person;
}

/** An organiser of the event whose session has reached AAL2 (a TOTP factor enrolled and confirmed). */
export async function organiserAal2(orgId: string, eventId: string, roles: string[] = ['organiser_editor']): Promise<Person> {
  const person = await memberOf(orgId, eventId, roles);
  const enrolment = await person.auth.enrolTotp();
  if (!enrolment.ok) throw new Error('enrolment failed');
  const confirmed = await person.auth.verifyTotp(enrolment.value.factorId, totp(enrolment.value.secret));
  if (!confirmed.ok) throw new Error('TOTP confirmation failed');
  return person;
}
