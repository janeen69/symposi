import { expect, test, type Page } from '@playwright/test';
import { addMembership, makeEvent, sql } from '../tests/integration/harness';
import { dropOrganisation, field, only, openMenu, shown, newMember, removeMember, signIn } from './support';

const APP = 'http://localhost:4200';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker

// Organisations made by tests, removed afterwards.
const made: string[] = [];
const event = async (status: string) => {
  const e = await makeEvent(status);
  made.push(e.orgId);
  return e;
};
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

const slugOf = async (eventId: string) => (await sql`select slug from public.events where id = ${eventId}`)[0].slug as string;
const notFound = (page: Page) => shown(page, 'not-found-title');

test('a wrong code is refused and keeps the person on sign-in', async ({ page }) => {
  const email = await newMember('attendee');
  try {
    await page.goto(`${APP}/`);
    await expect(page).toHaveURL(/\/sign-in\?returnTo=%2F$/);

    // Neutral, label-driven sign-in: a code or Google, no password.
    await expect(page.getByTestId('google')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);

    await field(page, 'email').fill(email);
    await page.getByTestId('send-code').click();
    await field(page, 'code').fill('00000000');
    await page.getByTestId('verify').click();
    await expect(page.getByTestId('error')).toHaveText('That code is not valid or has expired. Check it and try again.');
    await expect(page).toHaveURL(/\/sign-in/);
  } finally {
    await removeMember(email);
  }
});

test('sign in, land on the one event, and sign out', async ({ page }) => {
  const email = await newMember('attendee');
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(page).toHaveURL(`${APP}/e/spring-summit`);
    await expect(shown(page, 'event-title')).toHaveText('Spring Summit');

    await openMenu(page);

    await (await only(page, 'sign-out')).click();
    await expect(page).toHaveURL(`${APP}/sign-in`);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('auth-token')))).toEqual([]);
  } finally {
    await removeMember(email);
  }
});

test('a deep link while signed out returns there after sign-in', async ({ page }) => {
  const email = await newMember('attendee');
  try {
    await page.goto(`${APP}/e/spring-summit`);
    await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fe%2Fspring-summit$/);
    await signIn(page, email);
    await expect(page).toHaveURL(`${APP}/e/spring-summit`);
    await expect(shown(page, 'event-title')).toHaveText('Spring Summit');
  } finally {
    await removeMember(email);
  }
});

test('an unsafe return target is ignored', async ({ page }) => {
  const email = await newMember('attendee');
  try {
    await page.goto(`${APP}/sign-in?returnTo=${encodeURIComponent('https://evil.example/')}`);
    await signIn(page, email);
    await expect(page).toHaveURL(`${APP}/e/spring-summit`);
  } finally {
    await removeMember(email);
  }
});

test('a person with two events sees a list, switches, and never sees one event inside the other', async ({ page }) => {
  const email = await newMember('attendee');
  const other = await event('live');
  await sql`update public.events set name = 'Autumn Forum', primary_colour = '#aa3300' where id = ${other.eventId}`;
  await addMembership(other.orgId, other.eventId, { email }, ['attendee']);
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();
    await expect(shown(page, 'event-name')).toHaveText(['Autumn Forum', 'Spring Summit']);

    await shown(page, 'open-event').nth(0).click();
    await expect(shown(page, 'event-title')).toHaveText('Autumn Forum');
    await expect(page.locator('body')).not.toContainText('Spring Summit', { useInnerText: true });
    // Ionic keeps earlier pages in the DOM, hidden: look at the shell that is on screen.
    const colour = (p: Page) => p.evaluate(() => ([...document.querySelectorAll<HTMLElement>('sym-attendee-shell')].find((el) => !el.closest('.ion-page-hidden'))?.style.getPropertyValue('--ion-color-primary') ?? ''));
    expect(await colour(page)).toBe('#aa3300');

    await openMenu(page);

    await shown(page, 'switch-event').click();
    await expect(shown(page, 'events-title')).toBeVisible(); // two events: a list, not an automatic jump
    await shown(page, 'open-event').nth(1).click();
    await expect(shown(page, 'event-title')).toHaveText('Spring Summit');
    await expect(page.locator('body')).not.toContainText('Autumn Forum', { useInnerText: true });
    expect(await colour(page)).toBe('');
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--ion-color-primary'))).toBe('');
  } finally {
    await removeMember(email);
  }
});

test('an unknown event and another organisation’s event look the same', async ({ page }) => {
  const email = await newMember('attendee');
  const foreign = await event('live');
  const draft = await event('draft');
  await addMembership(draft.orgId, draft.eventId, { email }, ['attendee']);
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(page).toHaveURL(`${APP}/e/spring-summit`);

    const bodies: string[] = [];
    for (const slug of ['no-such-event', await slugOf(foreign.eventId), await slugOf(draft.eventId)]) {
      await page.goto(`${APP}/e/${slug}`);
      await expect(notFound(page)).toBeVisible();
      bodies.push((await page.locator('ion-content:visible').innerText()).trim());
    }
    expect(new Set(bodies).size).toBe(1);

    await shown(page, 'not-found-back').click();
    await expect(page).toHaveURL(`${APP}/e/spring-summit`);
  } finally {
    await removeMember(email);
  }
});

test('a person with no current event sees the empty state', async ({ page }) => {
  const email = await newMember('attendee');
  await sql`update public.events set status = 'archived' where id = '00000000-0000-0000-0000-00000000d001'`;
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'empty')).toHaveText('You are not part of any current event yet.');
  } finally {
    await sql`update public.events set status = 'live' where id = '00000000-0000-0000-0000-00000000d001'`;
    await removeMember(email);
  }
});

test('the 360px layout has no horizontal scroll', async ({ page }) => {
  const email = await newMember('attendee');
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  try {
    await page.goto(`${APP}/`);
    await expect(page.getByTestId('google')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await signIn(page, email);
    await expect(shown(page, 'event-title')).toHaveText('Spring Summit');
    expect(await overflow()).toBeLessThanOrEqual(0);
  } finally {
    await removeMember(email);
  }
});

test('offline with a stored session the shell still opens, with the events already seen, and they refresh when the network returns', async ({ page, context }) => {
  const email = await newMember('attendee');
  const other = await event('live');
  await addMembership(other.orgId, other.eventId, { email }, ['attendee']);
  try {
    await page.goto(`${BUILT}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();
    await expect(shown(page, 'open-event')).toHaveCount(2); // loaded online, so now stored on the device
    await page.reload(); // the service worker controls the page from the next load
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    // Chrome's offline mode does not stop requests to the loopback address, so cut the backend off explicitly too.
    const cutOff = (route: { abort(): Promise<void> }) => route.abort();
    await context.route('**/127.0.0.1:54321/**', cutOff);
    await context.setOffline(true);
    await page.reload();
    await expect(shown(page, 'events-title')).toBeVisible(); // signed in from the stored session, no sign-in screen
    await expect(page.getByTestId('google')).toHaveCount(0);
    await expect(shown(page, 'open-event')).toHaveCount(2); // the stored events, not an empty offline page
    await expect(shown(page, 'refresh-updated')).toBeVisible(); // when it was last updated (fresh, so no offline notice is needed)
    await context.unroute('**/127.0.0.1:54321/**', cutOff);
    await context.setOffline(false);
    await expect(shown(page, 'open-event')).toHaveCount(2);
  } finally {
    await removeMember(email);
  }
});
