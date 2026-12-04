import { expect, test, type Page } from '@playwright/test';
import { addMembership, makeEvent, sql } from '../tests/integration/harness';
import { dropOrganisation, newMember, only, openMenu, removeMember, shown, signIn } from './support';

const APP = 'http://localhost:4200';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker
const MINUTE = 60_000;

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

/** A second live event the person belongs to, with a known name. */
async function secondEvent(email: string, name: string) {
  const e = await makeEvent('live');
  made.push(e.orgId);
  await sql`update public.events set name = ${name} where id = ${e.eventId}`;
  await addMembership(e.orgId, e.eventId, { email }, ['attendee']);
  return e;
}

/** Requests the app makes for the events list: the thing the stale timer is there to save. */
function countEventListRequests(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (/\/rest\/v1\/events\?/.test(r.url())) seen.push(r.url());
  });
  return () => seen.length;
}

/** Everything the app keeps on the device, read straight from IndexedDB (not through the app). */
function deviceData(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ rows: { table: string; scopeId: string }[]; meta: unknown[]; owner: unknown[] }>((resolve) => {
        const open = indexedDB.open('symposi-cache');
        open.onerror = () => resolve({ rows: [], meta: [], owner: [] });
        open.onsuccess = () => {
          const db = open.result;
          const out = { rows: [], meta: [], owner: [] } as { rows: { table: string; scopeId: string }[]; meta: unknown[]; owner: unknown[] };
          const names = (['rows', 'meta', 'owner'] as const).filter((n) => db.objectStoreNames.contains(n));
          if (names.length === 0) return resolve(out);
          let left = names.length;
          for (const name of names) {
            const all = db.transaction(name).objectStore(name).getAll();
            all.onsuccess = () => {
              (out as Record<string, unknown[]>)[name] = all.result;
              if (--left === 0) {
                db.close();
                resolve(out);
              }
            };
          }
        };
      }),
  );
}

const eventNames = (page: Page) => shown(page, 'event-name').allInnerTexts();

/** Opens the first event and comes back to the list: a navigation inside the app, so nothing reloads and the page clock keeps its time. */
async function backToList(page: Page) {
  await shown(page, 'open-event').first().click();
  await expect(shown(page, 'event-title')).toBeVisible();
  await openMenu(page);
  await shown(page, 'switch-event').click();
  await expect(shown(page, 'events-title')).toBeVisible();
}

test('an event opened online opens offline from the cold start, with its label overrides and no data requests', async ({ page, context }) => {
  const email = await newMember('attendee');
  const other = await secondEvent(email, 'Autumn Forum');
  await sql`insert into public.event_labels (organisation_id, event_id, key, value) values (${other.orgId}, ${other.eventId}, 'shell.signout', 'Leave')`;
  const slug = (await sql`select slug from public.events where id = ${other.eventId}`)[0].slug as string;
  try {
    await page.goto(`${BUILT}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();
    await shown(page, 'open-event').first().click();
    await expect(shown(page, 'event-title')).toHaveText('Autumn Forum');
    await openMenu(page);
    await expect(await only(page, 'sign-out')).toHaveText('Leave'); // the override, read online
    await page.reload(); // the service worker controls the page from the next load
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    const cutOff = (route: { abort(): Promise<void> }) => route.abort();
    await context.route('**/127.0.0.1:54321/**', cutOff);
    await context.setOffline(true);
    // The cache covers the events and their labels. (The session's own membership lookup is a separate, existing request.)
    const dataRequests: string[] = [];
    page.on('request', (r) => /\/rest\/v1\/(events|event_labels)\b/.test(r.url()) && dataRequests.push(r.url()));

    await page.goto(`${BUILT}/e/${slug}`); // a cold start straight onto the event
    await expect(shown(page, 'event-title')).toHaveText('Autumn Forum');
    await openMenu(page);
    await expect(await only(page, 'sign-out')).toHaveText('Leave');
    expect(dataRequests).toEqual([]);
  } finally {
    await removeMember(email);
  }
});

test('stored events show without a request while fresh, refresh once when stale, and the refresh button is rate-limited', async ({ page }) => {
  const email = await newMember('attendee');
  const other = await secondEvent(email, 'Autumn Forum');
  try {
    await page.clock.install(); // time flows normally, but the test can jump it
    const requests = countEventListRequests(page);
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'event-name')).toHaveText(['Autumn Forum', 'Spring Summit']);
    const first = requests();
    expect(first).toBeGreaterThan(0);

    // Fresh: another visit to the list is answered from the device, so the old name is still there.
    await sql`update public.events set name = 'Autumn Forum 2' where id = ${other.eventId}`;
    await backToList(page);
    expect(await eventNames(page)).toEqual(['Autumn Forum', 'Spring Summit']);
    expect(requests()).toBe(first);

    // Stale (the events list goes stale after 10 minutes): shown at once, then replaced when the refresh lands.
    await page.clock.fastForward(11 * MINUTE);
    await backToList(page);
    await expect(shown(page, 'event-name')).toHaveText(['Autumn Forum 2', 'Spring Summit']);
    expect(requests()).toBe(first + 1);

    // The button is disabled inside the minimum interval, so pressing it cannot reach the server.
    const button = shown(page, 'refresh-button');
    await expect(button).toHaveClass(/button-disabled/); // Ionic marks a disabled ion-button with this class
    expect(requests()).toBe(first + 1);

    await sql`update public.events set name = 'Autumn Forum 3' where id = ${other.eventId}`;
    await page.clock.fastForward(31_000);
    await expect(button).not.toHaveClass(/button-disabled/);
    await button.click();
    await expect(shown(page, 'event-name')).toHaveText(['Autumn Forum 3', 'Spring Summit']);
    expect(requests()).toBe(first + 2);
  } finally {
    await removeMember(email);
  }
});

test('a revoked membership removes that event’s stored data after the next online refresh', async ({ page }) => {
  const email = await newMember('attendee');
  const other = await secondEvent(email, 'Autumn Forum');
  await sql`insert into public.event_labels (organisation_id, event_id, key, value) values (${other.orgId}, ${other.eventId}, 'shell.signout', 'Leave')`;
  try {
    await page.clock.install();
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await shown(page, 'open-event').first().click(); // Autumn Forum: its labels are now stored too
    await expect(shown(page, 'event-title')).toHaveText('Autumn Forum');
    await expect.poll(async () => (await deviceData(page)).rows.some((r) => r.table === 'labels' && r.scopeId === other.eventId)).toBe(true);
    await openMenu(page);
    await shown(page, 'switch-event').click();
    await expect(shown(page, 'events-title')).toBeVisible();

    await sql`delete from public.event_memberships where event_id = ${other.eventId} and email = ${email}`;
    await sql`delete from public.event_memberships where event_id = ${other.eventId} and user_id in (select id from auth.users where email = ${email})`;
    await page.clock.fastForward(11 * MINUTE);
    await backToList(page); // opens Autumn (still stored), returns to the list, which refreshes
    await expect(shown(page, 'event-name')).toHaveText(['Spring Summit']);
    await expect.poll(async () => (await deviceData(page)).rows.some((r) => r.scopeId === other.eventId)).toBe(false);
  } finally {
    await removeMember(email);
  }
});

test('sign-out empties the device, and the next person on it never sees the first person’s events', async ({ page }) => {
  const first = await newMember('attendee');
  const second = await newMember('attendee');
  const other = await secondEvent(first, 'Autumn Forum');
  try {
    await page.goto(`${APP}/`);
    await signIn(page, first);
    await expect(shown(page, 'event-name')).toHaveText(['Autumn Forum', 'Spring Summit']);
    expect((await deviceData(page)).rows.length).toBeGreaterThan(0);

    await shown(page, 'sign-out').click(); // the event list has its own sign-out; only an open event has the menu
    await expect(shown(page, 'sign-in-title')).toBeVisible();
    await expect.poll(async () => (await deviceData(page))).toEqual({ rows: [], meta: [], owner: [] });

    await signIn(page, second);
    await expect(page).toHaveURL(`${APP}/e/spring-summit`); // exactly one event: straight to it
    const data = await deviceData(page);
    expect(data.rows.some((r) => r.scopeId === other.eventId)).toBe(false);
    expect(JSON.stringify(data)).not.toContain('Autumn Forum');
    await expect(page.locator('body')).not.toContainText('Autumn Forum', { useInnerText: true });
  } finally {
    await removeMember(first);
    await removeMember(second);
  }
});
