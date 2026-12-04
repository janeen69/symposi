import { expect, test, type Browser, type Page } from '@playwright/test';
import { addMembership, makeEvent, organiserAal2, sql, uniqueEmail } from '../tests/integration/harness';
import { dropOrganisation, enrolOrganiser, openMenu, removeMember, shown, signIn } from './support';

const MANAGE = 'http://localhost:4201';
const ATTENDEE = 'http://localhost:4200';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker
const HOSTILE = '<img src=x onerror="window.__pwned=true"><script>window.__pwned=true</script>';
const MINUTE = 60_000;

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

type Fixture = { orgId: string; eventId: string; slug: string };

/** A live London event (so event time differs from UTC in summer). */
async function eventOf(name = 'Schedule Summit'): Promise<Fixture> {
  const e = await makeEvent('live');
  made.push(e.orgId);
  await sql`update public.events set name = ${name}, timezone = 'Europe/London' where id = ${e.eventId}`;
  const slug = (await sql`select slug from public.events where id = ${e.eventId}`)[0].slug as string;
  return { ...e, slug };
}

async function organiserAt(page: Page, f: Fixture, role: 'organiser_editor' | 'organiser_viewer', area = '') {
  const email = uniqueEmail(`e2e-${role}`);
  await addMembership(f.orgId, f.eventId, { email }, [role]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await enrolOrganiser(page, email);
  await page.goto(`${MANAGE}/e/${f.slug}${area}`);
  await expect(shown(page, 'event-title')).toBeVisible();
  return email;
}

async function attendeeView(browser: Browser, f: Fixture, base = ATTENDEE) {
  const email = uniqueEmail('e2e-attendee');
  await addMembership(f.orgId, f.eventId, { email }, ['attendee']);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(`${base}/e/${f.slug}`);
  return { page, email, context };
}

const fill = (page: Page, id: string, value: string) => page.getByTestId(id).fill(value);
const clickShown = (page: Page, id: string, nth = 0) => shown(page, id).nth(nth).click();

/** Inserts published schedule rows directly (the database as the organiser would have left it). */
async function seed(f: Fixture, rows: { title: string; start: string; end: string; published?: boolean; abstract?: string | null }[]) {
  const ids: string[] = [];
  for (const r of rows) {
    const [s] = await sql`insert into public.sessions (organisation_id, event_id, title, abstract_md, start_at, end_at, is_published) values (${f.orgId}, ${f.eventId}, ${r.title}, ${r.abstract ?? null}, ${r.start}, ${r.end}, ${r.published ?? true}) returning id`;
    ids.push(s.id as string);
  }
  return ids;
}

test('an editor builds a schedule in event time; an attendee sees the published sessions by day, filters by track and opens a session; drafts are absent', async ({ page, browser }) => {
  const f = await eventOf();
  const email = await organiserAt(page, f, 'organiser_editor', '/lists');
  try {
    // Lists: two tracks, a room, a type; reorder; and a track that will be deleted while in use.
    for (const name of ['Engineering', 'Design']) {
      await clickShown(page, 'new-track');
      await fill(page, 'field-name', name);
      await clickShown(page, 'save');
      await expect(shown(page, 'row-name').filter({ hasText: name })).toHaveCount(1);
    }
    await page.locator('[data-testid="section-track"] [data-testid="move-up"]:visible').nth(1).click();
    await expect(page.locator('[data-testid="section-track"] [data-testid="row-name"]:visible')).toHaveText(['Design', 'Engineering']);
    await clickShown(page, 'new-room');
    await fill(page, 'field-name', 'Hall A');
    await clickShown(page, 'save');
    await clickShown(page, 'new-session_type');
    await fill(page, 'field-name', 'Workshop');
    await clickShown(page, 'save');

    // Speakers: one published, one draft.
    await page.goto(`${MANAGE}/e/${f.slug}/speakers`);
    for (const [name, role] of [['Ada Lovelace', 'Analyst'], ['Draft Dan', 'Nobody']]) {
      await clickShown(page, 'new-speaker');
      await fill(page, 'field-name', name);
      await fill(page, 'field-job-title', role);
      await fill(page, 'field-bio', `Bio of **${name}**`);
      await clickShown(page, 'save');
      await expect(shown(page, 'speaker-name').filter({ hasText: name })).toHaveCount(1);
    }
    await clickShown(page, 'toggle-publish', 0);
    await expect(shown(page, 'speaker-state').nth(0)).toHaveText('Published');

    // Sessions: typed in London time (BST), so stored an hour earlier in UTC.
    const make = async (title: string, start: string, end: string, track: string, speakers: string[]) => {
      await page.goto(`${MANAGE}/e/${f.slug}/sessions/new`);
      await fill(page, 'field-title', title);
      await fill(page, 'field-start', start);
      await fill(page, 'field-end', end);
      await shown(page, 'field-track').selectOption({ label: track });
      await shown(page, 'field-room').selectOption({ label: 'Hall A' });
      await shown(page, 'field-type').selectOption({ label: 'Workshop' });
      for (const s of speakers) await shown(page, 'add-speaker').selectOption({ label: s });
      await fill(page, 'field-abstract', `About **${title}**`);
      await clickShown(page, 'save');
      await expect(shown(page, 'session-title').filter({ hasText: title })).toHaveCount(1);
    };
    await make('Opening', '2027-06-01T09:00', '2027-06-01T10:00', 'Engineering', ['Ada Lovelace', 'Draft Dan']);
    await make('Design day', '2027-06-02T11:00', '2027-06-02T12:00', 'Design', []);
    await make('Secret draft', '2027-06-01T14:00', '2027-06-01T15:00', 'Design', []);
    const stored = await sql`select title, start_at from public.sessions where event_id = ${f.eventId} order by start_at`;
    expect(new Date(stored[0].start_at as string).toISOString()).toBe('2027-06-01T08:00:00.000Z');
    await expect(shown(page, 'day')).toHaveCount(2);
    for (const title of ['Opening', 'Design day']) {
      await shown(page, 'session-row').filter({ hasText: title }).getByTestId('toggle-publish').click();
      await expect(shown(page, 'session-row').filter({ hasText: title }).getByTestId('session-state')).toHaveText('Published');
    }

    // The attendee reads it in London time, by day.
    const a = await attendeeView(browser, f);
    try {
      await a.page.goto(`${ATTENDEE}/e/${f.slug}/schedule`);
      await expect(shown(a.page, 'day-button')).toHaveCount(2);
      await expect(shown(a.page, 'session-title')).toHaveText(['Opening']);
      await expect(shown(a.page, 'session-time')).toHaveText(['09:00 to 10:00']);
      await expect(a.page.locator('body')).not.toContainText('Secret draft', { useInnerText: true });
      await shown(a.page, 'day-button').nth(1).click();
      await expect(shown(a.page, 'session-title')).toHaveText(['Design day']);
      await shown(a.page, 'track-filter').selectOption({ label: 'Engineering' });
      await expect(shown(a.page, 'day-empty')).toBeVisible();
      await shown(a.page, 'track-filter').selectOption({ label: 'All tracks' });
      await shown(a.page, 'day-button').nth(0).click();
      await shown(a.page, 'session-title').click();
      await expect(shown(a.page, 'session-room')).toHaveText('Hall A');
      await expect(shown(a.page, 'speaker-name')).toHaveText(['Ada Lovelace']); // the draft speaker is not shown
      await expect(shown(a.page, 'session').locator('strong').first()).toHaveText('Opening');
    } finally {
      await a.context.close();
      await removeMember(a.email);
    }

    // Deleting a track in use keeps its sessions.
    await page.goto(`${MANAGE}/e/${f.slug}/lists`);
    await page.locator('[data-testid="section-track"] [data-testid="delete"]:visible').first().click();
    await expect(shown(page, 'confirm')).toContainText('2 sessions');
    await clickShown(page, 'confirm-yes');
    await expect(page.locator('[data-testid="section-track"] [data-testid="row-name"]:visible')).toHaveCount(1);
    expect(await sql`select 1 from public.sessions where event_id = ${f.eventId} and track_id is null`).toHaveLength(2);
    expect(await sql`select 1 from public.sessions where event_id = ${f.eventId}`).toHaveLength(3);
  } finally {
    await removeMember(email);
  }
});

test('hostile text in titles, abstracts, names and biographies is literal in manage and in the attendee app, and nothing runs', async ({ page, browser }) => {
  const f = await eventOf();
  const [sp] = await sql`insert into public.speakers (organisation_id, event_id, name, company, bio_md, is_published) values (${f.orgId}, ${f.eventId}, ${HOSTILE}, ${HOSTILE}, ${HOSTILE}, true) returning id`;
  const [room] = await sql`insert into public.rooms (organisation_id, event_id, name) values (${f.orgId}, ${f.eventId}, ${HOSTILE}) returning id`;
  const [id] = await seed(f, [{ title: HOSTILE, start: '2027-06-01T08:00Z', end: '2027-06-01T09:00Z', abstract: HOSTILE }]);
  await sql`update public.sessions set room_id = ${room.id} where id = ${id}`;
  await sql`insert into public.session_speakers (organisation_id, event_id, session_id, speaker_id, sort_order) values (${f.orgId}, ${f.eventId}, ${id}, ${sp.id}, 0)`;
  const email = await organiserAt(page, f, 'organiser_editor', '/sessions');
  try {
    const pwned = (p: Page) => p.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned);
    await expect(shown(page, 'session-title')).toHaveText(HOSTILE);
    await page.goto(`${MANAGE}/e/${f.slug}/sessions/${id}`);
    await expect(shown(page, 'preview')).toContainText('<script>');
    await page.goto(`${MANAGE}/e/${f.slug}/speakers`);
    await expect(shown(page, 'speaker-name')).toHaveText(HOSTILE);
    await expect(page.locator('sym-speakers-edit-page img, sym-speakers-edit-page script')).toHaveCount(0);
    expect(await pwned(page)).toBeUndefined();

    const a = await attendeeView(browser, f);
    try {
      // The second screen is opened from the first, inside the app: a reload straight after the first request
      // would leave the schedule tables mid-attempt, and the reader refuses another attempt for 30 seconds.
      await a.page.goto(`${ATTENDEE}/e/${f.slug}/schedule`);
      await expect(a.page.locator('body')).toContainText('<script>', { useInnerText: true, timeout: 20_000 });
      await shown(a.page, 'session-title').click();
      await expect(shown(a.page, 'speaker-name')).toHaveText(HOSTILE);
      await expect(a.page.locator('body')).toContainText('<script>', { useInnerText: true });
      await expect(a.page.locator('sym-schedule-page img, sym-session-page img')).toHaveCount(0);
      expect(await pwned(a.page)).toBeUndefined();
    } finally {
      await a.context.close();
      await removeMember(a.email);
    }
  } finally {
    await removeMember(email);
  }
});

test('validation: end before start, a blank title, a time that does not exist and a duplicate list name save nothing', async ({ page }) => {
  const f = await eventOf();
  await sql`insert into public.tracks (organisation_id, event_id, name) values (${f.orgId}, ${f.eventId}, 'Engineering')`;
  const email = await organiserAt(page, f, 'organiser_editor', '/sessions/new');
  try {
    await fill(page, 'field-title', 'Talk');
    await fill(page, 'field-start', '2027-06-01T10:00');
    await fill(page, 'field-end', '2027-06-01T09:00');
    await clickShown(page, 'save');
    await expect(shown(page, 'error-time')).toBeVisible();
    await fill(page, 'field-title', '   ');
    await fill(page, 'field-end', '2027-06-01T11:00');
    await clickShown(page, 'save');
    await expect(shown(page, 'error-title')).toContainText('cannot be empty');
    await fill(page, 'field-title', 'Talk');
    await fill(page, 'field-start', '2027-03-28T01:30'); // clocks go forward at 01:00 in London
    await fill(page, 'field-end', '2027-03-28T03:00');
    await clickShown(page, 'save');
    await expect(shown(page, 'error-time')).toBeVisible();
    expect(await sql`select 1 from public.sessions where event_id = ${f.eventId}`).toHaveLength(0);

    await page.goto(`${MANAGE}/e/${f.slug}/lists`);
    await clickShown(page, 'new-track');
    await fill(page, 'field-name', 'engineering ');
    await clickShown(page, 'save');
    await expect(shown(page, 'editor-error')).toContainText('already used');
    expect(await sql`select 1 from public.tracks where event_id = ${f.eventId}`).toHaveLength(1);
  } finally {
    await removeMember(email);
  }
});

test('a viewer reads every row read-only and an altered client is refused; another organisation gets not-found; AAL1 cannot reach the editors', async ({ page }) => {
  const f = await eventOf('Mine');
  const other = await eventOf('Not mine');
  const [id] = await seed(f, [{ title: 'Draft talk', start: '2027-06-01T08:00Z', end: '2027-06-01T09:00Z', published: false }]);
  const email = await organiserAt(page, f, 'organiser_viewer', '/sessions');
  try {
    await expect(shown(page, 'session-title')).toHaveText(['Draft talk']);
    for (const id2 of ['new-session', 'toggle-publish', 'delete']) await expect(shown(page, id2)).toHaveCount(0);
    const viewer = await organiserAal2(f.orgId, f.eventId, ['organiser_viewer']);
    const { data, error } = await viewer.supabase.from('sessions').update({ title: 'Changed' }).eq('id', id).select('id');
    expect(error ?? null).toBeNull();
    expect(data).toEqual([]);
    expect((await sql`select title from public.sessions where id = ${id}`)[0].title).toBe('Draft talk');

    await page.goto(`${MANAGE}/e/${other.slug}/sessions`);
    await expect(shown(page, 'not-found-title')).toBeVisible();

    const aal1 = await page.context().browser()!.newContext();
    const p1 = await aal1.newPage();
    const email1 = uniqueEmail('e2e-aal1');
    await addMembership(f.orgId, f.eventId, { email: email1 }, ['organiser_editor']);
    await p1.goto(`${MANAGE}/`);
    await signIn(p1, email1);
    await expect(p1).toHaveURL(/\/mfa\/enrol/);
    await p1.goto(`${MANAGE}/e/${f.slug}/sessions`);
    await expect(p1).toHaveURL(/\/mfa\/enrol/);
    await aal1.close();
    await removeMember(email1);
  } finally {
    await removeMember(email);
  }
});

test('offline: an opened schedule reopens offline, an unpublished session is gone after a refresh, and sign-out clears the device', async ({ page, context, browser }) => {
  const f = await eventOf();
  const [keep, drop] = await seed(f, [
    { title: 'Stays', start: '2027-06-01T08:00Z', end: '2027-06-01T09:00Z' },
    { title: 'Goes away', start: '2027-06-01T10:00Z', end: '2027-06-01T11:00Z' },
  ]);
  const email = uniqueEmail('e2e-attendee');
  await addMembership(f.orgId, f.eventId, { email }, ['attendee']);
  try {
    await page.clock.install();
    await page.goto(`${BUILT}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, email);
    await expect(page).toHaveURL(`${BUILT}/e/${f.slug}`);
    await page.goto(`${BUILT}/e/${f.slug}/schedule`);
    await expect(shown(page, 'session-title')).toHaveText(['Stays', 'Goes away']);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    await page.goto(`${BUILT}/e/${f.slug}/schedule`);
    await expect(shown(page, 'session-title')).toHaveText(['Stays', 'Goes away']);
    await context.unroute('**/127.0.0.1:54321/**');
    await context.setOffline(false);

    await sql`update public.sessions set is_published = false where id = ${drop}`;
    await page.clock.fastForward(11 * MINUTE);
    await page.reload();
    await expect(shown(page, 'session-title')).toHaveText(['Stays']);
    const stored = await page.evaluate(() => new Promise<string>((resolve) => {
      const open = indexedDB.open('symposi-cache');
      open.onsuccess = () => {
        const all = open.result.transaction('rows').objectStore('rows').getAll();
        all.onsuccess = () => resolve(JSON.stringify(all.result));
      };
      open.onerror = () => resolve('');
    }));
    expect(stored).toContain('Stays');
    expect(stored).not.toContain('Goes away');
    expect(keep).toBeTruthy();

    await openMenu(page);
    await shown(page, 'sign-out').click();
    await expect(shown(page, 'sign-in-title')).toBeVisible();
    await expect.poll(() => page.evaluate(() => new Promise<number>((resolve) => {
      const open = indexedDB.open('symposi-cache');
      open.onsuccess = () => {
        const all = open.result.transaction('rows').objectStore('rows').getAll();
        all.onsuccess = () => resolve(all.result.length);
      };
      open.onerror = () => resolve(0);
    }))).toBe(0);
  } finally {
    await removeMember(email);
    void browser;
  }
});
