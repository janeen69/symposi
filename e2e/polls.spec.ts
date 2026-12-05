import { expect, test, type Browser, type Page } from '@playwright/test';
import { addMembership, makeEvent, sql, uniqueEmail } from '../tests/integration/harness';
import { dropOrganisation, enrolOrganiser, openMenu, removeMember, shown, signIn } from './support';

const ATTENDEE = 'http://localhost:4200';
const MANAGE = 'http://localhost:4201';
const BUILT = 'http://127.0.0.1:4300'; // the production build with the service worker
const HOUR = 3_600_000;
const HOSTILE = '<img src=x onerror="window.__pwned=true"><script>window.__pwned=true</script>';

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

type Fixture = { orgId: string; eventId: string; slug: string };

async function liveEvent(): Promise<Fixture> {
  const e = await makeEvent('live');
  made.push(e.orgId);
  const slug = (await sql`select slug from public.events where id = ${e.eventId}`)[0].slug as string;
  return { ...e, slug };
}

type PollSetup = { question?: string; status?: string; start?: number | null; end?: number | null; change?: boolean; results?: string; sessionId?: string | null; answers?: string[] };

/** A poll with its answers; `start` and `end` are offsets in ms from now. Returns the poll id and the answer ids in order. */
async function makePoll(f: Fixture, o: PollSetup = {}) {
  const now = Date.now();
  const at = (offset: number | null | undefined) => (offset === null || offset === undefined ? null : new Date(now + offset).toISOString());
  const status = o.status ?? 'published';
  const [poll] = await sql`insert into public.polls (organisation_id, event_id, session_id, question, status, start_at, end_at, allow_vote_change, results_visibility)
    values (${f.orgId}, ${f.eventId}, ${o.sessionId ?? null}, ${o.question ?? 'Best colour?'}, 'draft', ${at(o.start)}, ${at(o.end)}, ${o.change ?? false}, ${o.results ?? 'never'}) returning id`;
  const labels = o.answers ?? ['Red', 'Blue'];
  const ids: string[] = [];
  for (const [i, label] of labels.entries()) {
    const [row] = await sql`insert into public.poll_options (organisation_id, event_id, poll_id, label, sort_order) values (${f.orgId}, ${f.eventId}, ${poll.id}, ${label}, ${i}) returning id`;
    ids.push(row.id as string);
  }
  if (status !== 'draft') await sql`update public.polls set status = ${status} where id = ${poll.id}`;
  return { id: poll.id as string, options: ids };
}

async function attendee(browser: Browser, f: Fixture, base = ATTENDEE) {
  const email = uniqueEmail('e2e-polls');
  await addMembership(f.orgId, f.eventId, { email }, ['attendee']);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(`${base}/e/${f.slug}`);
  return { page, email, context };
}

const votesFor = async (email: string) =>
  sql`select v.poll_id, v.option_id, v.created_at, v.updated_at from public.poll_votes v join auth.users u on u.id = v.user_id where u.email = ${email} order by v.poll_id`;

/** Counts the requests the screens make for the polls tables and functions. */
function pollRequests(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (/\/rest\/v1\/(polls|poll_options|poll_votes)\?|\/rpc\/(poll_results|cast_poll_vote)/.test(r.url())) seen.push(r.url());
  });
  return { count: () => seen.length, results: () => seen.filter((u) => u.includes('poll_results')).length, reset: () => (seen.length = 0) };
}

const goPolls = async (page: Page, base: string, f: Fixture) => {
  await page.goto(`${base}/e/${f.slug}/polls`);
  await expect(shown(page, 'poll-question').first().or(shown(page, 'polls-empty'))).toBeVisible();
};
const refresh = async (page: Page) => {
  await shown(page, 'refresh-button').click();
};

test('a poll before its start shows as not open and cannot be opened; it opens when the time passes, without leaving the screen', async ({ browser }) => {
  const f = await liveEvent();
  const p = await makePoll(f, { start: 5_000 });
  const a = await attendee(browser, f);
  try {
    await goPolls(a.page, ATTENDEE, f);
    const row = shown(a.page, 'poll').first();
    await expect(row.locator('[data-testid="poll-state"]')).toHaveText('Not open yet');
    await expect(row.locator('a')).toHaveCount(0);
    await expect(row.locator('[data-testid="poll-opens"]')).toBeVisible();
    await expect(row.locator('a')).toHaveCount(1, { timeout: 15_000 });
    await expect(row.locator('[data-testid="poll-state"]')).toHaveText('Open');
    await row.locator('a').click();
    await expect(shown(a.page, 'vote-form')).toBeVisible();
    expect(p.options).toHaveLength(2);
  } finally {
    await removeMember(a.email);
  }
});

test('a person votes once, sees their answer, and the server holds one vote; without the change setting there is no way to change it', async ({ browser }) => {
  const f = await liveEvent();
  const p = await makePoll(f);
  const a = await attendee(browser, f);
  try {
    await goPolls(a.page, ATTENDEE, f);
    await shown(a.page, 'poll-question').click();
    await expect(shown(a.page, 'answer')).toHaveCount(2);
    await shown(a.page, 'answer').nth(1).check();
    await shown(a.page, 'vote').dblclick();
    await expect(shown(a.page, 'your-answer')).toContainText('Blue');
    await expect(shown(a.page, 'vote-form')).toHaveCount(0);
    await expect.poll(async () => (await votesFor(a.email)).map((r) => [r.poll_id, r.option_id])).toEqual([[p.id, p.options[1]]]);
  } finally {
    await removeMember(a.email);
  }
});

test('where the poll allows it a person changes their vote, and the server keeps one row', async ({ browser }) => {
  const f = await liveEvent();
  const p = await makePoll(f, { change: true });
  const a = await attendee(browser, f);
  try {
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${p.id}`);
    await shown(a.page, 'answer').nth(0).check();
    await shown(a.page, 'vote').click();
    await expect.poll(async () => (await votesFor(a.email)).map((r) => r.option_id)).toEqual([p.options[0]]);
    await expect(shown(a.page, 'vote')).toHaveText('Change vote');
    await shown(a.page, 'answer').nth(1).check();
    await shown(a.page, 'vote').click();
    await expect.poll(async () => (await votesFor(a.email)).map((r) => r.option_id)).toEqual([p.options[1]]);
  } finally {
    await removeMember(a.email);
  }
});

test('a poll that ended while the screen was open refuses the vote with its own message', async ({ browser }) => {
  const f = await liveEvent();
  const p = await makePoll(f);
  const a = await attendee(browser, f);
  try {
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${p.id}`);
    await expect(shown(a.page, 'vote-form')).toBeVisible();
    await sql`update public.polls set status = 'ended' where id = ${p.id}`;
    await shown(a.page, 'answer').nth(0).check();
    await shown(a.page, 'vote').click();
    await expect(shown(a.page, 'vote-error')).toContainText('closed');
    expect(await votesFor(a.email)).toEqual([]);
  } finally {
    await removeMember(a.email);
  }
});

test('the four results rules: hidden with its reason and no request, or shown with counts', async ({ browser }) => {
  const f = await liveEvent();
  const never = await makePoll(f, { results: 'never', question: 'Never' });
  const afterClose = await makePoll(f, { results: 'after_close', question: 'After close' });
  const closed = await makePoll(f, { results: 'after_close', question: 'Closed', status: 'ended' });
  const afterVote = await makePoll(f, { results: 'after_vote', question: 'After vote' });
  const always = await makePoll(f, { results: 'always', question: 'Always' });
  const a = await attendee(browser, f);
  const requests = pollRequests(a.page);
  try {
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${never.id}`);
    await expect(shown(a.page, 'results-hidden')).toHaveText('The results of this poll are not shown.');
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${afterClose.id}`);
    await expect(shown(a.page, 'results-hidden')).toHaveText('The results are shown when the poll has ended.');
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${afterVote.id}`);
    await expect(shown(a.page, 'results-hidden')).toHaveText('The results are shown after you have voted.');
    expect(requests.results()).toBe(0);

    await shown(a.page, 'answer').nth(0).check();
    await shown(a.page, 'vote').click();
    await expect(shown(a.page, 'result')).toHaveCount(2);
    await expect(shown(a.page, 'results-total')).toHaveText('1 votes in all');

    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${always.id}`);
    await expect(shown(a.page, 'result')).toHaveCount(2);

    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${closed.id}`);
    await expect(shown(a.page, 'result')).toHaveCount(2);
  } finally {
    await removeMember(a.email);
  }
});

test('reopening a voted poll with hidden results makes no request for it', async ({ browser }) => {
  const f = await liveEvent();
  await makePoll(f, { results: 'never' });
  const a = await attendee(browser, f);
  const requests = pollRequests(a.page);
  try {
    await goPolls(a.page, ATTENDEE, f);
    await shown(a.page, 'poll-question').click();
    await shown(a.page, 'answer').nth(0).check();
    await shown(a.page, 'vote').click();
    await expect(shown(a.page, 'your-answer')).toBeVisible();
    requests.reset();
    await shown(a.page, 'polls-back').click();
    await expect(shown(a.page, 'poll-state')).toHaveText('You voted');
    await shown(a.page, 'poll-question').click();
    await expect(shown(a.page, 'your-answer')).toContainText('Red');
    await expect(shown(a.page, 'results-hidden')).toBeVisible();
    expect(requests.count()).toBe(0);
  } finally {
    await removeMember(a.email);
  }
});

test('offline the poll and the own vote are shown; voting and totals say a connection is needed and nothing is queued', async ({ browser }) => {
  const f = await liveEvent();
  const voted = await makePoll(f, { question: 'Voted poll', change: true, results: 'always' });
  await makePoll(f, { question: 'Fresh poll' });
  const a = await attendee(browser, f, BUILT);
  try {
    const { page, context } = a;
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.goto(`${BUILT}/e/${f.slug}/polls/${voted.id}`);
    await shown(page, 'answer').nth(1).check();
    await shown(page, 'vote').click();
    await expect(shown(page, 'poll-state')).toHaveText('You voted'); // the vote is on the server and in the cache
    await expect(shown(page, 'result')).toHaveCount(2);
    await goPolls(page, BUILT, f);
    await expect(shown(page, 'poll')).toHaveCount(2);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.route('**/127.0.0.1:54321/**', (route) => route.abort());
    await context.setOffline(true);
    await page.reload();
    await expect(shown(page, 'poll')).toHaveCount(2);
    await shown(page, 'poll-question').filter({ hasText: 'Voted poll' }).click();
    await expect(shown(page, 'poll-state')).toHaveText('You voted');
    await expect(shown(page, 'answer').nth(1)).toBeChecked();
    await expect(shown(page, 'needs-connection')).toHaveText('You need an internet connection to do this.');
    await expect(shown(page, 'vote')).toBeDisabled();
    await expect(shown(page, 'results-offline')).toBeVisible();
    await expect(shown(page, 'result')).toHaveCount(0);

    await shown(page, 'polls-back').click();
    await shown(page, 'poll-question').filter({ hasText: 'Fresh poll' }).click();
    await expect(shown(page, 'needs-connection')).toBeVisible();
    await expect(shown(page, 'vote')).toBeDisabled();
    expect(await votesFor(a.email)).toHaveLength(1);
  } finally {
    await removeMember(a.email);
  }
});

test('another attendee sees nothing of a vote; an organiser sees totals and no names, and markup as text', async ({ browser, page }) => {
  const f = await liveEvent();
  const p = await makePoll(f, { question: HOSTILE, answers: [HOSTILE, 'Plain'], results: 'never' });
  const a = await attendee(browser, f);
  const b = await attendee(browser, f);
  const organiser = uniqueEmail('e2e-organiser');
  await addMembership(f.orgId, f.eventId, { email: organiser }, ['organiser_viewer']);
  try {
    await a.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${p.id}`);
    await expect(shown(a.page, 'poll-question')).toHaveText(HOSTILE);
    await shown(a.page, 'answer').nth(0).check();
    await shown(a.page, 'vote').click();
    await expect(shown(a.page, 'your-answer')).toBeVisible();
    expect(await a.page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();

    await b.page.goto(`${ATTENDEE}/e/${f.slug}/polls/${p.id}`);
    await expect(shown(b.page, 'vote-form')).toBeVisible();
    await expect(shown(b.page, 'your-answer')).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 900 });
    await enrolOrganiser(page, organiser);
    await page.goto(`${MANAGE}/e/${f.slug}/polls/${p.id}`);
    await expect(shown(page, 'total-row')).toHaveCount(2);
    await expect(shown(page, 'total-all')).toHaveText('1 votes in all');
    await expect(shown(page, 'totals')).toHaveAttribute('aria-label', 'Totals (organisers only)');
    await expect(shown(page, 'save')).toHaveCount(0); // a viewer cannot edit
    await expect(shown(page, 'field-question')).toBeDisabled();
    expect(await page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();
    await expect(shown(page, 'totals')).not.toContainText(a.email);
  } finally {
    await removeMember(a.email);
    await removeMember(b.email);
    await sql`delete from auth.users where email = ${organiser}`;
  }
});

test('an editor creates a poll, publishes it, ends it, reopens it and archives it; the attendee follows after a refresh', async ({ browser, page }) => {
  test.setTimeout(240_000);
  const f = await liveEvent();
  const a = await attendee(browser, f);
  const editor = uniqueEmail('e2e-editor');
  await addMembership(f.orgId, f.eventId, { email: editor }, ['organiser_editor']);
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await enrolOrganiser(page, editor);
    await page.goto(`${MANAGE}/e/${f.slug}/polls/new`);
    await shown(page, 'field-question').fill('Lunch?');
    await shown(page, 'answer-field').nth(0).fill('Pizza');
    await shown(page, 'answer-field').nth(1).fill('Soup');
    await shown(page, 'save').click();
    await expect(shown(page, 'poll-row')).toHaveCount(1);
    await expect(shown(page, 'poll-status')).toHaveText('Draft');
    const [stored] = await sql`select id, status from public.polls where event_id = ${f.eventId}`;
    expect(stored.status).toBe('draft');

    await goPolls(a.page, ATTENDEE, f);
    await expect(shown(a.page, 'polls-empty')).toBeVisible();

    await shown(page, 'poll-question').click();
    await shown(page, 'set-published').click();
    await expect(shown(page, 'current-state')).toHaveText('Published');
    await refresh(a.page);
    await expect(shown(a.page, 'poll-state')).toHaveText('Open');

    await shown(page, 'set-ended').click();
    await expect(shown(page, 'current-state')).toHaveText('Ended');
    await a.page.waitForTimeout(31_000); // the polls table is refreshed at most every 30 seconds
    await refresh(a.page);
    await expect(shown(a.page, 'poll-state')).toHaveText('Closed');

    await shown(page, 'set-published').click(); // reopen
    await expect(shown(page, 'current-state')).toHaveText('Published');

    await shown(page, 'set-archived').click();
    await expect(shown(page, 'current-state')).toHaveText('Archived');
    await a.page.waitForTimeout(31_000);
    await refresh(a.page);
    await expect(shown(a.page, 'polls-empty')).toBeVisible();

    await shown(page, 'set-published').click(); // republish
    await a.page.waitForTimeout(31_000);
    await refresh(a.page);
    await expect(shown(a.page, 'poll-state')).toHaveText('Open');
  } finally {
    await removeMember(a.email);
    await sql`delete from auth.users where email = ${editor}`;
  }
});

test('signing out removes the polls and the own votes from the device', async ({ browser }) => {
  const f = await liveEvent();
  const p = await makePoll(f);
  const a = await attendee(browser, f);
  try {
    const { page } = a;
    await page.goto(`${ATTENDEE}/e/${f.slug}/polls/${p.id}`);
    await shown(page, 'answer').nth(0).check();
    await shown(page, 'vote').click();
    await expect(shown(page, 'your-answer')).toBeVisible();
    const stored = () => page.evaluate(() => new Promise<string[]>((resolve) => {
      const open = indexedDB.open('symposi-cache');
      open.onerror = () => resolve([]);
      open.onsuccess = () => {
        if (!open.result.objectStoreNames.contains('rows')) return resolve([]);
        const all = open.result.transaction('rows').objectStore('rows').getAll();
        all.onsuccess = () => resolve((all.result as { table: string }[]).map((r) => r.table).filter((t) => t.startsWith('poll')));
      };
    }));
    expect((await stored()).sort()).toEqual(['pollOptions', 'pollOptions', 'pollVotes', 'polls']);
    await openMenu(page);
    await shown(page, 'sign-out').click();
    await expect(shown(page, 'sign-in-title')).toBeVisible();
    expect(await stored()).toEqual([]);
  } finally {
    await removeMember(a.email);
  }
});
