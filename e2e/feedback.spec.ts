import { expect, test, type Browser, type Page } from '@playwright/test';
import { addMembership, makeEvent, sql, uniqueEmail } from '../tests/integration/harness';
import { dropOrganisation, enrolOrganiser, openMenu, removeMember, shown, signIn } from './support';

const ATTENDEE = 'http://localhost:4200';
const MANAGE = 'http://localhost:4201';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const HOSTILE = '<img src=x onerror="window.__pwned=true"><script>window.__pwned=true</script>';

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

type Fixture = { orgId: string; eventId: string; slug: string; running: { id: string; code: string }; upcoming: { id: string }; finished: { id: string } };

/** A live event with a session that is running now, one that starts in two days, and one that ended three days ago (the window is 24 hours). */
async function eventWithSessions(): Promise<Fixture> {
  const e = await makeEvent('live');
  made.push(e.orgId);
  const slug = (await sql`select slug from public.events where id = ${e.eventId}`)[0].slug as string;
  const add = async (title: string, start: number, end: number) => {
    const [s] = await sql`insert into public.sessions (organisation_id, event_id, title, start_at, end_at, is_published) values (${e.orgId}, ${e.eventId}, ${title}, ${new Date(start).toISOString()}, ${new Date(end).toISOString()}, true) returning id, feedback_code`;
    return { id: s.id as string, code: s.feedback_code as string };
  };
  const now = Date.now();
  const running = await add('Running talk', now - HOUR, now + HOUR);
  const upcoming = await add('Tomorrow talk', now + 2 * DAY, now + 2 * DAY + HOUR);
  const finished = await add('Old talk', now - 3 * DAY, now - 3 * DAY + HOUR);
  return { ...e, slug, running, upcoming, finished };
}

async function attendee(browser: Browser, f: Fixture, base = ATTENDEE, name?: string) {
  const email = uniqueEmail('e2e-feedback');
  await addMembership(f.orgId, f.eventId, { email }, ['attendee']);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(`${base}/e/${f.slug}`);
  if (name) await sql`update public.profiles set display_name = ${name} where user_id = (select id from auth.users where email = ${email})`;
  return { page, email, context };
}

const rowsFor = async (email: string) =>
  sql`select f.session_id, f.rating, f.comment, f.submitted_at, f.created_at, f.updated_at from public.session_feedback f join auth.users u on u.id = f.user_id where u.email = ${email} order by f.session_id`;

const openSession = async (page: Page, base: string, f: Fixture, sessionId: string) => {
  await page.goto(`${base}/e/${f.slug}/schedule/${sessionId}`);
  await expect(shown(page, 'session')).toBeVisible();
};

/** Enters the code, picks a rating and sends the form. */
async function leaveFeedback(page: Page, code: string, rating: number, comment: string) {
  await shown(page, 'feedback-open').click();
  await shown(page, 'feedback-code').fill(code);
  await shown(page, 'feedback-code-submit').click();
  await shown(page, `feedback-rating-${rating}`).check();
  await shown(page, 'feedback-comment').fill(comment);
  await shown(page, 'feedback-submit').click();
}

test('a wrong code keeps the form closed; the right code lets an attendee send feedback, and they can change it later without the code', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f);
  try {
    await openSession(a.page, ATTENDEE, f, f.running.id);
    await shown(a.page, 'feedback-open').click();
    await shown(a.page, 'feedback-code').fill('WRONG');
    await shown(a.page, 'feedback-code-submit').click();
    await expect(shown(a.page, 'feedback-code-wrong')).toBeVisible();
    await expect(shown(a.page, 'feedback-form')).toHaveCount(0);
    expect(await rowsFor(a.email)).toEqual([]);

    await shown(a.page, 'feedback-code').fill(f.running.code.toLowerCase());
    await shown(a.page, 'feedback-code-submit').click();
    await expect(shown(a.page, 'feedback-notice')).toContainText('organisers of this event can see your name');
    await shown(a.page, 'feedback-rating-4').check();
    await shown(a.page, 'feedback-comment').fill('Really good');
    await shown(a.page, 'feedback-submit').click();
    await expect(shown(a.page, 'feedback-sent')).toBeVisible();
    await expect.poll(async () => (await rowsFor(a.email)).map((r) => [r.session_id, r.rating, r.comment])).toEqual([[f.running.id, 4, 'Really good']]);
    await expect(shown(a.page, 'feedback-pending')).toHaveCount(0);
    const [first] = await rowsFor(a.email);
    expect(Math.abs(new Date(first.created_at as string).getTime() - new Date(first.submitted_at as string).getTime())).toBeLessThan(30_000); // sent online: the two times are close

    // Back to it later: the form opens pre-filled, no code, and a new answer replaces the old one.
    await openSession(a.page, ATTENDEE, f, f.running.id);
    await expect(shown(a.page, 'feedback-mine-rating')).toContainText('4 out of 5');
    await shown(a.page, 'feedback-open').click();
    await expect(shown(a.page, 'feedback-code-form')).toHaveCount(0);
    await expect(shown(a.page, 'feedback-comment')).toHaveValue('Really good');
    await shown(a.page, 'feedback-rating-5').check();
    await shown(a.page, 'feedback-submit').click();
    await expect.poll(async () => (await rowsFor(a.email)).map((r) => r.rating)).toEqual([5]);
    const [second] = await rowsFor(a.email);
    expect(second.created_at).toEqual(first.created_at);
    expect(new Date(second.updated_at as string).getTime()).toBeGreaterThanOrEqual(new Date(first.updated_at as string).getTime());
  } finally {
    await removeMember(a.email);
  }
});

test('feedback is offered only while the window is open: not before the session, not after the window; an old answer is read-only', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f);
  try {
    await openSession(a.page, ATTENDEE, f, f.upcoming.id);
    await expect(shown(a.page, 'feedback-open')).toHaveCount(0);
    await expect(shown(a.page, 'feedback-closed')).toHaveCount(0);
    await openSession(a.page, ATTENDEE, f, f.finished.id);
    await expect(shown(a.page, 'feedback-open')).toHaveCount(0);
    await expect(shown(a.page, 'feedback-closed')).toContainText('closed');
    // The event can widen the window: a person who opens the event afterwards gets the three day window.
    await sql`update public.events set feedback_window_hours = 120 where id = ${f.eventId}`;
    const c = await attendee(browser, f);
    try {
      await openSession(c.page, ATTENDEE, f, f.finished.id);
      await expect(shown(c.page, 'feedback-open')).toBeVisible();
    } finally {
      await removeMember(c.email);
    }
  } finally {
    await removeMember(a.email);
  }
});

test('offline: feedback is kept, shown as waiting, and sent when the connection returns, with the device time and the server time apart', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f, BUILT);
  try {
    const { page, context } = a;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto(`${BUILT}/e/${f.slug}/schedule`);
    await expect(shown(page, 'session-title').first()).toBeVisible();
    await openSession(page, BUILT, f, f.running.id);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(shown(page, 'feedback-open')).toBeVisible();

    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    await leaveFeedback(page, f.running.code, 3, 'Written offline');
    await expect(shown(page, 'feedback-pending')).toBeVisible();
    await expect(shown(page, 'feedback-mine-rating')).toContainText('3 out of 5');
    expect(await rowsFor(a.email)).toEqual([]);
    await page.waitForTimeout(2000);

    await context.unroute('**/127.0.0.1:54321/**');
    await context.setOffline(false);
    await expect.poll(async () => (await rowsFor(a.email)).map((r) => [r.rating, r.comment])).toEqual([[3, 'Written offline']]);
    await expect(shown(page, 'feedback-pending')).toHaveCount(0);
    const [row] = await rowsFor(a.email);
    expect(new Date(row.created_at as string).getTime() - new Date(row.submitted_at as string).getTime()).toBeGreaterThan(1500); // queued for a while before the server saw it
  } finally {
    await removeMember(a.email);
  }
});

test('another attendee sees nothing of it; an organiser reads it with the author’s name, as text, in the summary and the entries', async ({ browser, page }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f, ATTENDEE, 'Annie Attendee');
  const b = await attendee(browser, f);
  const organiser = uniqueEmail('e2e-organiser');
  await addMembership(f.orgId, f.eventId, { email: organiser }, ['organiser_viewer']);
  try {
    await openSession(a.page, ATTENDEE, f, f.running.id);
    await leaveFeedback(a.page, f.running.code, 2, HOSTILE);
    await expect.poll(async () => (await rowsFor(a.email)).length).toBe(1);

    await openSession(b.page, ATTENDEE, f, f.running.id);
    await expect(shown(b.page, 'feedback-mine-rating')).toHaveCount(0);
    await expect(shown(b.page, 'feedback-open')).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await enrolOrganiser(page, organiser);
    await page.goto(`${MANAGE}/e/${f.slug}/feedback`);
    const row = shown(page, 'feedback-row').filter({ hasText: 'Running talk' });
    await expect(row.locator('[data-testid="row-count"]')).toHaveText('1');
    await expect(row.locator('[data-testid="row-average"]')).toHaveText('2');
    await expect(shown(page, 'field-window')).toBeDisabled(); // a viewer cannot change the window
    await row.locator('[data-testid="open-session"]').click();
    await expect(shown(page, 'entry-author')).toHaveText('Annie Attendee');
    await expect(shown(page, 'entry-rating')).toContainText('2 / 5');
    await expect(shown(page, 'entry-comment')).toHaveText(HOSTILE);
    await expect(shown(page, 'entry-submitted')).toBeVisible();
    await expect(shown(page, 'entry-received')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();
  } finally {
    await removeMember(a.email);
    await removeMember(b.email);
    await sql`delete from auth.users where email = ${organiser}`;
  }
});

test('an editor sees the session’s code in manage, renews it, and sets the window', async ({ page }) => {
  const f = await eventWithSessions();
  const editor = uniqueEmail('e2e-editor');
  await addMembership(f.orgId, f.eventId, { email: editor }, ['organiser_editor']);
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await enrolOrganiser(page, editor);
    await page.goto(`${MANAGE}/e/${f.slug}/sessions/${f.running.id}`);
    await expect(shown(page, 'feedback-code')).toHaveText(f.running.code);
    await shown(page, 'renew-code').click();
    await expect(shown(page, 'code-renewed')).toBeVisible();
    const [row] = await sql`select feedback_code from public.sessions where id = ${f.running.id}`;
    expect(row.feedback_code).not.toBe(f.running.code);
    await expect(shown(page, 'feedback-code')).toHaveText(row.feedback_code as string);

    await page.goto(`${MANAGE}/e/${f.slug}/feedback`);
    await shown(page, 'field-window').fill('48');
    await shown(page, 'save-window').click();
    await expect(shown(page, 'window-saved')).toBeVisible();
    expect((await sql`select feedback_window_hours from public.events where id = ${f.eventId}`)[0].feedback_window_hours).toBe(48);
    await shown(page, 'field-window').fill('721');
    await shown(page, 'save-window').click();
    // The browser's own number validation (max 720) stops the submit, so nothing is saved.
    expect(await shown(page, 'field-window').evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(false);
    expect((await sql`select feedback_window_hours from public.events where id = ${f.eventId}`)[0].feedback_window_hours).toBe(48);
  } finally {
    await sql`delete from auth.users where email = ${editor}`;
  }
});

test('signing out drops feedback that was not sent yet', async ({ browser }) => {
  const f = await eventWithSessions();
  const a = await attendee(browser, f, BUILT);
  try {
    const { page, context } = a;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto(`${BUILT}/e/${f.slug}/schedule`);
    await expect(shown(page, 'session-title').first()).toBeVisible();
    await openSession(page, BUILT, f, f.running.id);
    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    await leaveFeedback(page, f.running.code, 4, 'Never sent');
    await expect(shown(page, 'feedback-pending')).toBeVisible();
    await context.setOffline(false); // the browser is back, the server is still unreachable, so it stays queued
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
