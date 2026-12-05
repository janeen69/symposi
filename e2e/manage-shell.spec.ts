import { expect, test, type Page } from '@playwright/test';
import { sql, totp } from '../tests/integration/harness';
import { DEMO_EVENT, DEMO_ORG, ageSignInCodeFor, field, newMember, removeMember, only, shown, signIn } from './support';

const APP = 'http://localhost:4201';


/** Signs in and enrols an authenticator on the enrolment screen; returns the secret. Ends on the event list. */
async function enrol(page: Page, email: string): Promise<string> {
  await page.goto(`${APP}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/mfa\/enrol/);
  await expect(page.getByTestId('qr')).toBeVisible();
  const secret = await page.getByTestId('secret').innerText();
  await field(page, 'mfa-code').fill(totp(secret));
  await page.getByTestId('mfa-confirm').click();
  await expect(shown(page, 'events-title')).toBeVisible();
  return secret;
}

test('an organiser enrols, reaches their events, and meets the challenge next time', async ({ page }) => {
  const email = await newMember('organiser_owner');
  try {
    const secret = await enrol(page, email);
    await expect(shown(page, 'event-name')).toHaveText('Spring Summit'); // organisers always see the list

    await (await only(page, 'sign-out')).click();
    await expect(page).toHaveURL(`${APP}/sign-in`);

    await ageSignInCodeFor(email);
    await signIn(page, email);
    await expect(page).toHaveURL(/\/mfa\/challenge/);
    await expect(page.locator('body')).not.toContainText('Spring Summit', { useInnerText: true });

    await field(page, 'mfa-code').fill('000000');
    await page.getByTestId('mfa-confirm').click();
    await expect(page.getByTestId('error')).toHaveText('That authenticator code is not valid. Try again.');

    await field(page, 'mfa-code').fill(totp(secret, 1));
    await page.getByTestId('mfa-confirm').click();
    await expect(shown(page, 'event-name')).toHaveText('Spring Summit');
  } finally {
    await removeMember(email);
  }
});

test('a person who only attends is told this account manages no events', async ({ page }) => {
  const email = await newMember('attendee');
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(page).toHaveURL(`${APP}/no-access`);
    await expect(page.getByTestId('no-access')).toHaveText('This account does not manage any events.');
    await expect(page.locator('body')).not.toContainText('Spring Summit', { useInnerText: true });

    // Typing an event address does not get around it.
    await page.goto(`${APP}/e/spring-summit`);
    await expect(page).toHaveURL(`${APP}/no-access`);
  } finally {
    await removeMember(email);
  }
});

/** Signs in as a fresh organiser at this viewport width and opens the demo event. */
async function openEventAt(page: Page, email: string, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await enrol(page, email);
  await (await only(page, 'open-event')).click();
  await expect(page).toHaveURL(`${APP}/e/spring-summit`);
  await expect(await only(page, 'shell-title')).toHaveText('Spring Summit'); // the page transition has finished
}

test('from 1024px the menu sits beside the content, with no toggle', async ({ page }) => {
  const email = await newMember('organiser_owner');
  try {
    await openEventAt(page, email, 1280);
    await expect(shown(page, 'menu')).toBeVisible();
    // The areas first, then the actions; the overview is the open area.
    const ids = await page.locator('ion-menu ion-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(ids).toEqual(['menu-overview', 'menu-pages', 'menu-faq', 'menu-venues', 'menu-sessions', 'menu-speakers', 'menu-lists', 'menu-polls', 'menu-feedback', 'menu-wording', 'menu-events', 'menu-sign-out']);
    await expect(shown(page, 'menu-overview')).toHaveAttribute('aria-current', 'page');
    await shown(page, 'menu-faq').click();
    await expect(page).toHaveURL(`${APP}/e/spring-summit/faq`);
    await expect(shown(page, 'menu-faq')).toHaveAttribute('aria-current', 'page');
    await expect(shown(page, 'menu-toggle')).toBeHidden();
  } finally {
    await removeMember(email);
  }
});

test('below 1024px the menu is folded behind a toggle', async ({ page }) => {
  const email = await newMember('organiser_owner');
  try {
    await openEventAt(page, email, 800);
    await expect(page.getByTestId('menu')).toBeHidden();
    await expect(shown(page, 'menu-toggle')).toBeVisible();
    await shown(page, 'menu-toggle').click();
    await expect(shown(page, 'menu')).toBeVisible();
  } finally {
    await removeMember(email);
  }
});

test('a viewer sees the event read-only', async ({ page }) => {
  const email = `e2e-viewer-${Date.now()}@example.test`;
  await sql`insert into public.event_memberships (organisation_id, event_id, email, roles) values (${DEMO_ORG}, ${DEMO_EVENT}, ${email}, ${['organiser_viewer']})`;
  try {
    await enrol(page, email);
    await (await only(page, 'open-event')).click();
    await expect(shown(page, 'read-only')).toHaveText('You can view this event but not change it.');
  } finally {
    await removeMember(email);
  }
});
