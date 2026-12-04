import { expect, type Page } from '@playwright/test';
import { mailCount, signInCode, signInWithCode, sql, totp, uniqueEmail, waitForMail } from '../tests/integration/harness';

export const DEMO_ORG = '00000000-0000-0000-0000-00000000d000';
export const DEMO_EVENT = '00000000-0000-0000-0000-00000000d001';

/**
 * A live event must keep at least one linked organiser owner (a database guard, which we never bypass), and the
 * seed's owner is only an unlinked invitation. So tests that add and remove an organiser first make sure a
 * permanent "keeper" owner exists. It lives in the local dev database until the next `npm run db:reset`.
 */
async function ensureKeeperOwner() {
  const [row] = await sql`select 1 as present from public.event_memberships where event_id = ${DEMO_EVENT} and user_id is not null and 'organiser_owner' = any(roles) limit 1`;
  if (row) return;
  const keeper = await signInWithCode('e2e-keeper@example.test');
  await sql`insert into public.event_memberships (organisation_id, event_id, user_id, roles) values (${DEMO_ORG}, ${DEMO_EVENT}, ${keeper.userId}, ${['organiser_owner']}) on conflict do nothing`;
}

/** A fresh address with an unlinked membership of the demo event; signing in with it links the membership. */
export async function newMember(role: 'attendee' | 'organiser_owner'): Promise<string> {
  if (role === 'organiser_owner') await ensureKeeperOwner();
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

/** Drives a sign-in form (the real screen or the dev smoke screen): request a code, read it from Mailpit, enter it. */
export async function signIn(page: Page, email: string) {
  const before = await mailCount(email); // a returning address already has mail: wait for the new one
  await field(page, 'email').fill(email);
  await page.getByTestId('send-code').click();
  const code = signInCode(await waitForMail(email, before));
  await field(page, 'code').fill(code);
  await page.getByTestId('verify').click();
}

/** A text field by test id: a plain input (dev smoke screens) or the input inside an `ion-input` (the real screens). */
export const field = (page: Page, testId: string) => page.locator(`input[data-testid="${testId}"], [data-testid="${testId}"] input`);

/** Makes the stored sign-in code look old, so the same address can request another at once (the 60 second limit). */
export async function ageSignInCodeFor(email: string) {
  await sql`update auth.users set confirmation_sent_at = now() - interval '20 minutes', recovery_sent_at = now() - interval '20 minutes' where email = ${email}`;
}

/** Removes an organisation and its events created by a test. Do not call the harness cleanup() from specs: it closes the shared connection. */
export async function dropOrganisation(orgId: string) {
  await sql`delete from public.events where organisation_id = ${orgId}`;
  await sql`delete from public.organisations where id = ${orgId}`;
}

export async function dropUser(userId: string) {
  await sql`delete from auth.users where id = ${userId}`;
}

/** The element with this test id that is on screen. Ionic keeps earlier pages in the DOM, hidden, so a plain test id can match two. */
export const shown = (page: Page, testId: string) => page.locator(`[data-testid="${testId}"]:visible`);

/** Like `shown`, but waits until page transitions have finished and exactly one such element is on screen. */
export async function only(page: Page, testId: string) {
  const locator = shown(page, testId);
  await expect(locator).toHaveCount(1);
  return locator;
}

/** Opens the attendee side menu of the event on screen. Its entries (switch event, sign out) are not visible until it is open. */
export async function openMenu(page: Page) {
  await (await only(page, 'menu-toggle')).click();
  await expect(page.locator('ion-menu.show-menu')).toHaveCount(1);
}

/** Signs in to the manage app and enrols an authenticator on the enrolment screen; returns the secret. Ends on the event list (AAL2). */
export async function enrolOrganiser(page: Page, email: string, app = 'http://localhost:4201'): Promise<string> {
  await page.goto(`${app}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/mfa\/enrol/);
  await expect(page.getByTestId('qr')).toBeVisible();
  const secret = await page.getByTestId('secret').innerText();
  await field(page, 'mfa-code').fill(totp(secret));
  await page.getByTestId('mfa-confirm').click();
  await expect(shown(page, 'events-title')).toBeVisible();
  return secret;
}
