import { expect, test, type Page } from '@playwright/test';
import { addMembership, makeEvent, sql, uniqueEmail } from '../tests/integration/harness';
import { dropOrganisation, openMenu, removeMember, shown, signIn } from './support';

const APP = 'http://localhost:4200';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker
const MINUTE = 60_000;

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

type Fixture = { orgId: string; eventId: string; slug: string; name: string };

/** A live event of its own organisation, with published and unpublished content of every kind. */
async function contentEvent(name: string, colour: string | null = null): Promise<Fixture> {
  const e = await makeEvent('live');
  made.push(e.orgId);
  await sql`update public.events set name = ${name}, primary_colour = ${colour}, start_date = '2027-05-01', end_date = '2027-05-03', timezone = 'Europe/London' where id = ${e.eventId}`;
  const slug = (await sql`select slug from public.events where id = ${e.eventId}`)[0].slug as string;
  const ins = { o: e.orgId, e: e.eventId };
  const [g1] = await sql`insert into public.faq_groups (organisation_id, event_id, title, sort_order, is_published) values (${ins.o}, ${ins.e}, ${name + ' General'}, 0, true) returning id`;
  const [g2] = await sql`insert into public.faq_groups (organisation_id, event_id, title, sort_order, is_published) values (${ins.o}, ${ins.e}, 'Hidden group', 1, false) returning id`;
  await sql`insert into public.faq_entries (organisation_id, event_id, group_id, question, answer_md, sort_order, is_published) values
    (${ins.o}, ${ins.e}, ${g1.id}, ${name + ' where?'}, 'Right **here**', 0, true),
    (${ins.o}, ${ins.e}, ${g1.id}, 'Draft question', 'x', 1, false),
    (${ins.o}, ${ins.e}, ${g2.id}, 'Orphan question', 'x', 0, true)`;
  await sql`insert into public.venues (organisation_id, event_id, name, address, notes_md, sort_order, is_published) values
    (${ins.o}, ${ins.e}, ${name + ' Hall'}, E'1 High Street\n<b>Floor 2</b>', 'Doors at **eight**', 0, true),
    (${ins.o}, ${ins.e}, 'Secret Annex', null, null, 1, false)`;
  await sql`insert into public.info_pages (organisation_id, event_id, slug, title, body_md, sort_order, is_published) values
    (${ins.o}, ${ins.e}, 'about', 'About us', E'<script>window.__pwned = true</script> <img src=x onerror="window.__pwned = true">\n\n[bad](javascript:window.__pwned=true) and [good](https://example.org)', 0, true),
    (${ins.o}, ${ins.e}, 'draft', 'Draft page', 'x', 1, false)`;
  return { ...e, slug, name };
}

/** A person who belongs to the given events. */
async function member(...events: Fixture[]) {
  const email = uniqueEmail('e2e-home');
  for (const e of events) await addMembership(e.orgId, e.eventId, { email }, ['attendee']);
  return email;
}

const go = async (page: Page, id: 'home' | 'info' | 'faq' | 'venues') => {
  await openMenu(page);
  await shown(page, `menu-${id}`).click();
};

/** Opens the first event of the list and returns to the list through the menu: a navigation inside the app, so the page clock keeps its time. */
async function openFirstAndBack(page: Page) {
  await shown(page, 'open-event').first().click();
  await expect(shown(page, 'event-title')).toBeVisible();
  await openMenu(page);
  await shown(page, 'switch-event').click();
  await expect(shown(page, 'events-title')).toBeVisible();
}

/** What the app keeps on the device, read straight from IndexedDB. */
function storedRows(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ table: string; scopeId: string }[]>((resolve) => {
        const open = indexedDB.open('symposi-cache');
        open.onerror = () => resolve([]);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('rows')) return resolve([]);
          const all = db.transaction('rows').objectStore('rows').getAll();
          all.onsuccess = () => { db.close(); resolve(all.result); };
        };
      }),
  );
}
const hasRows = async (page: Page, table: string, scopeId: string) => (await storedRows(page)).some((r) => r.table === table && r.scopeId === scopeId);

test('a member tours home, info, FAQ and venues from the menu; unpublished content is absent and hostile text is inert', async ({ page }) => {
  const a = await contentEvent('Alpha Summit');
  const email = await member(a);
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(page).toHaveURL(`${APP}/e/${a.slug}`); // one event: straight in

    // Home: name, intro with the event name, dates with the zone named, and a link to each area.
    await expect(shown(page, 'event-title')).toHaveText('Alpha Summit');
    await expect(shown(page, 'home-intro')).toHaveText('Welcome to Alpha Summit.');
    await expect(shown(page, 'home-dates')).toContainText('(Europe/London)');
    await expect(shown(page, 'home-dates')).toContainText('2027');

    await go(page, 'faq');
    await expect(page).toHaveURL(`${APP}/e/${a.slug}/faq`);
    await expect(shown(page, 'faq-group')).toHaveCount(1); // the unpublished group (and its published orphan) are absent
    await expect(shown(page, 'faq-entry')).toHaveCount(1);
    await shown(page, 'faq-entry').locator('summary').click();
    await expect(shown(page, 'faq-entry').locator('strong')).toHaveText('here');
    await expect(page.locator('body')).not.toContainText('Draft question', { useInnerText: true });
    await expect(page.locator('body')).not.toContainText('Orphan question', { useInnerText: true });

    await go(page, 'venues');
    await expect(shown(page, 'venue')).toHaveCount(1);
    await expect(shown(page, 'venue-address')).toHaveText('1 High Street\n<b>Floor 2</b>'); // line break kept, markup literal
    await expect(shown(page, 'venue').locator('strong')).toHaveText('eight');
    await expect(page.locator('body')).not.toContainText('Secret Annex', { useInnerText: true });

    await go(page, 'info');
    await expect(shown(page, 'pages-list').locator('ion-item')).toHaveText(['About us']);
    await shown(page, 'pages-list').locator('ion-item').click();
    await expect(page).toHaveURL(`${APP}/e/${a.slug}/pages/about`);
    await expect(shown(page, 'info-page').locator('h1')).toHaveText('About us');
    await expect(shown(page, 'info-page')).toContainText('<script>window.__pwned = true</script>'); // shown as text
    const links = shown(page, 'info-page').locator('a');
    await expect(links).toHaveCount(1); // javascript: is text, https is a link
    await expect(links).toHaveAttribute('href', 'https://example.org');
    await expect(links).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();

    // An unpublished or unknown page, and an unknown area.
    await page.goto(`${APP}/e/${a.slug}/pages/draft`);
    await expect(shown(page, 'page-not-found')).toHaveText('This page is not available.');
    await page.goto(`${APP}/e/${a.slug}/nowhere`);
    await expect(page).toHaveURL(`${APP}/e/${a.slug}`);
  } finally {
    await removeMember(email);
  }
});

test('the menu fits a 360px phone, closes on choosing, and ends with switch event and sign out', async ({ page }) => {
  const a = await contentEvent('Alpha Summit');
  const email = await member(a);
  try {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'event-title')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await openMenu(page);
    const ids = await page.locator('ion-menu.show-menu ion-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(ids).toEqual(['menu-home', 'menu-schedule', 'menu-polls', 'menu-info', 'menu-faq', 'menu-venues', 'switch-event', 'sign-out']);
    expect(await page.locator('ion-menu.show-menu').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(page.locator('ion-menu.show-menu ion-item[aria-current="page"]')).toHaveAttribute('data-testid', 'menu-home');

    await shown(page, 'menu-faq').click();
    await expect(page.locator('ion-menu.show-menu')).toHaveCount(0); // closed again
    await openMenu(page);
    await expect(page.locator('ion-menu.show-menu ion-item[aria-current="page"]')).toHaveAttribute('data-testid', 'menu-faq');
  } finally {
    await removeMember(email);
  }
});

test('content opened online is there offline from a cold start with no content requests; an event never opened shows the offline message', async ({ page, context }) => {
  const a = await contentEvent('Alpha Summit');
  const b = await contentEvent('Bravo Forum');
  const email = await member(a, b);
  try {
    await page.goto(`${BUILT}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();
    await page.locator('[data-testid="open-event"]:visible').first().click(); // opens the first listed event: remember which
    await expect(shown(page, 'event-title')).toBeVisible();
    const opened = (await shown(page, 'event-title').innerText()).includes('Alpha') ? a : b;
    const never = opened === a ? b : a;
    await expect.poll(() => hasRows(page, 'infoPages', opened.eventId)).toBe(true);
    await go(page, 'faq');
    await expect(shown(page, 'faq-entry')).toHaveCount(1);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    const contentRequests: string[] = [];
    page.on('request', (r) => /\/rest\/v1\/(faq_groups|faq_entries|venues|info_pages)\b/.test(r.url()) && contentRequests.push(r.url()));

    await page.goto(`${BUILT}/e/${opened.slug}/faq`);
    await expect(shown(page, 'faq-entry')).toHaveCount(1);
    await expect(shown(page, 'faq-entry')).toContainText(`${opened.name} where?`);
    await go(page, 'venues');
    await expect(shown(page, 'venue')).toContainText(`${opened.name} Hall`);
    await go(page, 'info');
    await expect(shown(page, 'pages-list').locator('ion-item')).toHaveText(['About us']);

    // Never opened: nothing is stored for it, so the screen says it is offline rather than pretending it is empty.
    await page.goto(`${BUILT}/e/${never.slug}/faq`);
    await expect(shown(page, 'content-offline')).toHaveText('You are offline. Your events will load when you are back online.');
    await expect(shown(page, 'faq-empty')).toHaveCount(0);
    expect(contentRequests).toEqual([]);
  } finally {
    await removeMember(email);
  }
});

test('an event the person does not belong to is not found, and a removed membership removes its stored content', async ({ page }) => {
  const a = await contentEvent('Alpha Summit');
  const b = await contentEvent('Bravo Forum');
  const stranger = await contentEvent('Hidden Congress'); // another organisation
  const email = await member(a, b);
  try {
    await page.clock.install();
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();

    for (const path of ['', '/faq', '/venues', '/pages', '/pages/about']) {
      await page.goto(`${APP}/e/${stranger.slug}${path}`);
      await expect(shown(page, 'not-found-title')).toBeVisible();
      await expect(page.locator('body')).not.toContainText('Hidden Congress', { useInnerText: true });
    }
    expect(await hasRows(page, 'faqGroups', stranger.eventId)).toBe(false);

    // Open Alpha: its content is stored.
    await page.goto(`${APP}/`);
    await expect(shown(page, 'events-title')).toBeVisible();
    await page.locator('[data-testid="open-event"]:visible', { hasText: '' }).nth(0).click();
    const title = await shown(page, 'event-title').innerText();
    const opened = title.includes('Alpha') ? a : b;
    await expect.poll(() => hasRows(page, 'faqEntries', opened.eventId)).toBe(true);

    // The membership is removed; when the list next refreshes, everything stored for that event goes.
    await sql`delete from public.event_memberships where event_id = ${opened.eventId} and email = ${email}`;
    await sql`delete from public.event_memberships where event_id = ${opened.eventId} and user_id in (select id from auth.users where email = ${email})`;
    await page.clock.fastForward(11 * MINUTE);
    await openMenu(page);
    await shown(page, 'switch-event').click();
    await expect(shown(page, 'events-title')).toBeVisible();
    await expect(shown(page, 'event-name')).toHaveCount(1);
    for (const table of ['faqGroups', 'faqEntries', 'venues', 'infoPages', 'labels']) await expect.poll(() => hasRows(page, table, opened.eventId), table).toBe(false);
    await page.goto(`${APP}/e/${opened.slug}/faq`);
    await expect(shown(page, 'not-found-title')).toBeVisible();
  } finally {
    await removeMember(email);
  }
});

test('stale content refreshes in place, the refresh button is limited, and an unpublished venue disappears', async ({ page }) => {
  const a = await contentEvent('Alpha Summit');
  const b = await contentEvent('Bravo Forum');
  const email = await member(a, b);
  const contentRequests: string[] = [];
  try {
    await page.clock.install();
    page.on('request', (r) => /\/rest\/v1\/venues\b/.test(r.url()) && contentRequests.push(r.url()));
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();
    await shown(page, 'open-event').first().click();
    const name = await shown(page, 'event-title').innerText();
    const mine = name.includes('Alpha') ? a : b;
    await go(page, 'venues');
    await expect(shown(page, 'venue')).toHaveCount(1);
    const first = contentRequests.length;
    expect(first).toBeGreaterThan(0);

    // Fresh: opening it again is answered from the device.
    await openMenu(page);
    await shown(page, 'switch-event').click();
    await expect(shown(page, 'events-title')).toBeVisible();
    await shown(page, 'open-event').first().click();
    await go(page, 'venues');
    await expect(shown(page, 'venue')).toHaveCount(1);
    expect(contentRequests.length).toBe(first);

    // The venue is unpublished; content goes stale after 30 minutes: shown at once, replaced when the refresh lands.
    await sql`update public.venues set is_published = false where event_id = ${mine.eventId} and name = ${mine.name + ' Hall'}`;
    await page.clock.fastForward(31 * MINUTE);
    await openMenu(page);
    await shown(page, 'switch-event').click();
    await expect(shown(page, 'events-title')).toBeVisible();
    await shown(page, 'open-event').first().click();
    await go(page, 'venues');
    await expect(shown(page, 'venue')).toHaveCount(0);
    await expect(shown(page, 'venues-empty')).toHaveText('No venues have been published yet.');
    expect(contentRequests.length).toBe(first + 1);

    // Inside the minimum interval the button is disabled and no request is made.
    const button = shown(page, 'refresh-button');
    await expect(button).toHaveClass(/button-disabled/);
    await expect(shown(page, 'refresh-wait')).toHaveText('You have just refreshed. Please wait a moment before trying again.');
    expect(contentRequests.length).toBe(first + 1);

    await sql`update public.venues set is_published = true where event_id = ${mine.eventId} and name = ${mine.name + ' Hall'}`;
    await page.clock.fastForward(31_000);
    await expect(button).not.toHaveClass(/button-disabled/);
    await button.click();
    await expect(shown(page, 'venue')).toHaveCount(1);
    expect(contentRequests.length).toBe(first + 2);
  } finally {
    await removeMember(email);
  }
});

test('switching from one event to another leaves nothing of the first: name, colours or content', async ({ page }) => {
  const a = await contentEvent('Alpha Summit', '#aa3300');
  const b = await contentEvent('Bravo Forum');
  const email = await member(a, b);
  try {
    await page.goto(`${APP}/`);
    await signIn(page, email);
    await expect(shown(page, 'events-title')).toBeVisible();
    await shown(page, 'open-event').first().click();
    await expect(shown(page, 'event-title')).toHaveText('Alpha Summit');
    await go(page, 'faq');
    await expect(shown(page, 'faq-entry')).toContainText('Alpha Summit where?');
    const colour = () => page.evaluate(() => ([...document.querySelectorAll<HTMLElement>('sym-attendee-shell')].find((el) => !el.closest('.ion-page-hidden'))?.style.getPropertyValue('--ion-color-primary') ?? ''));
    expect(await colour()).toBe('#aa3300');

    await openMenu(page);
    await shown(page, 'switch-event').click();
    await expect(shown(page, 'events-title')).toBeVisible();
    await shown(page, 'open-event').nth(1).click();
    await expect(shown(page, 'event-title')).toHaveText('Bravo Forum');
    await go(page, 'faq');
    await expect(shown(page, 'faq-entry')).toContainText('Bravo Forum where?');
    await expect(page.locator('body')).not.toContainText('Alpha Summit', { useInnerText: true });
    expect(await colour()).toBe('');
  } finally {
    await removeMember(email);
  }
});
