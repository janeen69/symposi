import type { Page } from '@playwright/test';
import { signInCode, sql, uniqueEmail, waitForMail } from '../tests/integration/harness';

export const DEMO_ORG = '00000000-0000-0000-0000-00000000d000';
export const DEMO_EVENT = '00000000-0000-0000-0000-00000000d001';

/** A fresh address with an unlinked membership of the demo event; signing in with it links the membership. */
export async function newMember(role: 'attendee' | 'organiser_owner'): Promise<string> {
  const email = uniqueEmail(`e2e-${role}`);
  await sql`insert into public.event_memberships (organisation_id, event_id, email, roles) values (${DEMO_ORG}, ${DEMO_EVENT}, ${email}, ${[role]})`;
  return email;
}

export async function removeMember(email: string) {
  // Auth may still be writing to the user row when a test ends, so retry once on a transient error.
  try {
    await removeMemberOnce(email);
  } catch {
    await new Promise((r) => setTimeout(r, 500));
    await removeMemberOnce(email);
  }
}

async function removeMemberOnce(email: string) {
  await sql`delete from public.event_memberships where event_id = ${DEMO_EVENT} and (lower(email) = ${email} or user_id in (select id from auth.users where email = ${email}))`;
  await sql`delete from auth.users where email = ${email}`;
}

/** Drives the dev smoke screen's sign-in form: request a code, read it from Mailpit, enter it. */
export async function signIn(page: Page, email: string) {
  await page.getByTestId('email').fill(email);
  await page.getByTestId('send-code').click();
  const code = signInCode(await waitForMail(email));
  await page.getByTestId('code').fill(code);
  await page.getByTestId('verify').click();
}
