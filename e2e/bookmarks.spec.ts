import { expect, test, type Browser } from '@playwright/test';
import { addMembership, makeEvent, sql, uniqueEmail } from '../tests/integration/harness';
import { dropOrganisation, openMenu, removeMember, shown, signIn } from './support';

const ATTENDEE = 'http://localhost:4200';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

async function eventWithSessions() {
  const e = await makeEvent('live');
  made.push(e.orgId);
  const slug = (await sql`select slug from public.events where id = ${e.eventId}`)[0].slug as string;
  const ids: string[] = [];
  for (const [title, start] of [['Opening', '2027-06-01T08:00Z'], ['Closing', '2027-06-01T15:00Z']]) {
    const [s] = await sql`insert into public.sessions (organisation_id, event_id, title, start_at, end_at, is_published) values (${e.orgId}, ${e.eventId}, ${title}, ${start}, ${new Date(Date.parse(start) + 3_600_000).toISOString()}, true) returning id`;
    ids.push(s.id as string);
  }
  return { ...e, slug, ids };
}

const rowsFor = async (email: string) =>
  (await sql`select b.session_id from public.bookmarks b join auth.users u on u.id = b.user_id where u.email = ${email}`).map((r) => r.session_id as string);

async function attendee(browser: Browser, f: { orgId: string; eventId: string; slug: string }, base: string) {
  const email = uniqueEmail('e2e-bookmark');
  await addMembership(f.orgId, f.eventId, { email }, ['attendee']);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(`${base}/e/${f.slug}`);
  return { page, email, context };
}

test('an attendee bookmarks a session online and sees it on the server and under My schedule; another attendee sees nothing', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f, ATTENDEE);
  const b = await attendee(browser, f, ATTENDEE);
  try {
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/schedule`);
    await expect(shown(a.page, 'session-title')).toHaveText(['Opening', 'Closing']);
    await shown(a.page, 'bookmark').first().click();
    await expect(shown(a.page, 'bookmark').first()).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => rowsFor(a.email)).toEqual([f.ids[0]]);
    await expect(shown(a.page, 'bookmark-pending')).toHaveCount(0);

    await shown(a.page, 'mine-filter').click();
    await expect(shown(a.page, 'session-title')).toHaveText(['Opening']);

    await b.page.goto(`${ATTENDEE}/e/${f.slug}/schedule`);
    await expect(shown(b.page, 'session-title')).toHaveText(['Opening', 'Closing']);
    await expect(shown(b.page, 'bookmark').first()).toHaveAttribute('aria-pressed', 'false');
    await shown(b.page, 'mine-filter').click();
    await expect(shown(b.page, 'schedule-empty')).toContainText('You have not added any sessions yet.');
    expect(await rowsFor(b.email)).toEqual([]);

    await shown(a.page, 'bookmark').first().click(); // remove again
    await expect.poll(() => rowsFor(a.email)).toEqual([]);
  } finally {
    await removeMember(a.email);
    await removeMember(b.email);
  }
});

test('offline: a bookmark is kept, shows under My schedule, and is sent when the connection returns', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f, BUILT);
  try {
    const { page, context } = a;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto(`${BUILT}/e/${f.slug}/schedule`);
    await expect(shown(page, 'session-title')).toHaveText(['Opening', 'Closing']);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(shown(page, 'session-title')).toHaveText(['Opening', 'Closing']);

    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    await shown(page, 'bookmark').nth(1).click();
    await shown(page, 'bookmark').nth(0).click();
    await expect(shown(page, 'bookmark-pending')).toHaveCount(2);
    expect(await rowsFor(a.email)).toEqual([]);

    await shown(page, 'mine-filter').click();
    await expect(shown(page, 'session-title')).toHaveText(['Opening', 'Closing']); // both were added
    await shown(page, 'mine-filter').click();

    await context.unroute('**/127.0.0.1:54321/**');
    await context.setOffline(false);
    await expect.poll(async () => (await rowsFor(a.email)).sort()).toEqual([...f.ids].sort());
    await expect(shown(page, 'bookmark-pending')).toHaveCount(0);
  } finally {
    await removeMember(a.email);
  }
});

test('signing out drops changes that were not sent yet', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f, BUILT);
  try {
    const { page, context } = a;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto(`${BUILT}/e/${f.slug}/schedule`);
    await expect(shown(page, 'session-title')).toHaveText(['Opening', 'Closing']);
    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    await shown(page, 'bookmark').first().click();
    await expect(shown(page, 'bookmark-pending')).toHaveCount(1);
    await context.setOffline(false); // the browser is back, the server is still unreachable, so the write stays queued
    await openMenu(page);
    await shown(page, 'sign-out').click();
    await expect(shown(page, 'sign-in-title')).toBeVisible();
    await context.unroute('**/127.0.0.1:54321/**');
    await page.waitForTimeout(1500);
    expect(await rowsFor(a.email)).toEqual([]);
    const queued = await page.evaluate(() => new Promise<number>((resolve) => {
      const open = indexedDB.open('symposi-cache');
      open.onsuccess = () => {
        if (!open.result.objectStoreNames.contains('outbox')) return resolve(0);
        const all = open.result.transaction('outbox').objectStore('outbox').getAll();
        all.onsuccess = () => resolve(all.result.length);
      };
      open.onerror = () => resolve(0);
    }));
    expect(queued).toBe(0);
  } finally {
    await removeMember(a.email);
  }
});
