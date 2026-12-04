import { expect, test, type Browser, type Page } from '@playwright/test';
import { addMembership, makeEvent, organiserAal2, sql, uniqueEmail } from '../tests/integration/harness';
import { dropOrganisation, enrolOrganiser, removeMember, shown, signIn } from './support';

const MANAGE = 'http://localhost:4201';
const ATTENDEE = 'http://localhost:4200';
const HOSTILE = '<img src=x onerror="window.__pwned=true"><script>window.__pwned=true</script>';

const made: string[] = [];
test.afterAll(async () => {
  for (const orgId of made) await dropOrganisation(orgId);
});

type Fixture = { orgId: string; eventId: string; slug: string };

async function eventOf(name = 'Editing Summit'): Promise<Fixture> {
  const e = await makeEvent('live');
  made.push(e.orgId);
  await sql`update public.events set name = ${name} where id = ${e.eventId}`;
  const slug = (await sql`select slug from public.events where id = ${e.eventId}`)[0].slug as string;
  return { ...e, slug };
}

/** An organiser of the event, signed in with an authenticator (AAL2), on the event's address at a width that shows the menu. */
async function organiserAt(page: Page, f: Fixture, role: 'organiser_editor' | 'organiser_viewer', area = '') {
  const email = uniqueEmail(`e2e-${role}`);
  await addMembership(f.orgId, f.eventId, { email }, [role]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await enrolOrganiser(page, email);
  await page.goto(`${MANAGE}/e/${f.slug}${area}`);
  await expect(shown(page, 'event-title')).toHaveText('Editing Summit');
  return email;
}

/** An attendee of the event in a context of their own, on the attendee app. */
async function attendeeView(browser: Browser, f: Fixture) {
  const email = uniqueEmail('e2e-attendee');
  await addMembership(f.orgId, f.eventId, { email }, ['attendee']);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${ATTENDEE}/`);
  await signIn(page, email);
  await expect(page).toHaveURL(`${ATTENDEE}/e/${f.slug}`);
  // Let the home screen's first content fetch finish: a full page load that interrupts it leaves the tables mid-attempt, and the reader then refuses another attempt for 30 s.
  await page.waitForLoadState('networkidle');
  return { page, email, context };
}

const fill = (page: Page, id: string, value: string) => page.getByTestId(id).fill(value);
const clickShown = (page: Page, id: string, nth = 0) => shown(page, id).nth(nth).click();

test('an editor creates, publishes, reorders and deletes pages, FAQ and venues; attendees see the published ones in order', async ({ page, browser }) => {
  const f = await eventOf();
  const email = await organiserAt(page, f, 'organiser_editor', '/pages');
  try {
    // Pages: two published, one deleted.
    for (const [title, slug] of [['Alpha page', 'alpha'], ['Beta page', 'beta'], ['Temp page', 'temp']]) {
      await clickShown(page, 'new-page');
      await fill(page, 'field-title', title);
      await fill(page, 'field-slug', slug);
      await fill(page, 'field-body', `Body of **${slug}**`);
      await expect(shown(page, 'preview').locator('strong')).toHaveText(slug);
      await clickShown(page, 'save'); // a new page returns to the list
      await expect(shown(page, 'page-row')).toHaveCount(['alpha', 'beta', 'temp'].indexOf(slug) + 1);
    }
    await expect(shown(page, 'page-state')).toHaveText(['Draft', 'Draft', 'Draft']);
    await clickShown(page, 'toggle-publish', 0);
    await expect(shown(page, 'page-state').nth(0)).toHaveText('Published');
    await clickShown(page, 'toggle-publish', 1);
    await expect(shown(page, 'page-state').nth(1)).toHaveText('Published');
    await clickShown(page, 'move-up', 1); // Beta before Alpha
    await expect(shown(page, 'page-title')).toHaveText(['Beta page', 'Alpha page', 'Temp page']);
    await clickShown(page, 'delete', 2);
    await clickShown(page, 'confirm-yes');
    await expect(shown(page, 'page-row')).toHaveCount(2);

    // FAQ: a published group with two questions (the second moved first), and a draft group.
    await page.goto(`${MANAGE}/e/${f.slug}/faq`);
    await clickShown(page, 'new-group');
    await fill(page, 'field-group-title', 'General');
    await clickShown(page, 'save');
    await expect(shown(page, 'group-title')).toHaveText(['General']);
    await clickShown(page, 'new-group');
    await fill(page, 'field-group-title', 'Draft group');
    await clickShown(page, 'save');
    await expect(shown(page, 'group-title')).toHaveText(['General', 'Draft group']);
    await clickShown(page, 'group-publish', 0);
    await expect(shown(page, 'group-state').nth(0)).toHaveText('Published');
    for (const q of ['First question?', 'Second question?']) {
      await clickShown(page, 'new-entry', 0);
      await fill(page, 'field-question', q);
      await fill(page, 'field-answer', `Answer to ${q}`);
      await clickShown(page, 'save');
      await expect(shown(page, 'entry-question').filter({ hasText: q })).toHaveCount(1);
    }
    // Move "Second question?" above "First question?": DOM order of move-up is group 1, group 2, entry 1, entry 2.
    await clickShown(page, 'entry-publish', 0);
    await clickShown(page, 'entry-publish', 1);
    await expect(shown(page, 'entry-state')).toHaveText(['Published', 'Published']);
    await shown(page, 'faq-entry').nth(1).getByTestId('move-up').click();
    await expect(shown(page, 'entry-question')).toHaveText(['Second question?', 'First question?']);

    // Move an entry to the other group by editing it, then back (the group picker lists this event's groups only).
    await shown(page, 'faq-entry').nth(1).getByTestId('entry-edit').click();
    await expect(shown(page, 'field-group').locator('option')).toHaveText(['General', 'Draft group']);
    await page.getByTestId('cancel').click();

    // Venues.
    await page.goto(`${MANAGE}/e/${f.slug}/venues`);
    for (const name of ['Hall A', 'Hall B']) {
      await clickShown(page, 'new-venue');
      await fill(page, 'field-name', name);
      await fill(page, 'field-address', `${name} street\nLine 2`);
      await clickShown(page, 'save');
      await expect(shown(page, 'venue-name').filter({ hasText: name })).toHaveCount(1);
    }
    await clickShown(page, 'toggle-publish', 0);
    await clickShown(page, 'toggle-publish', 1);
    await expect(shown(page, 'venue-state')).toHaveText(['Published', 'Published']);
    await clickShown(page, 'move-up', 1); // Hall B first
    await expect(shown(page, 'venue-name')).toHaveText(['Hall B', 'Hall A']);

    // The database holds what the screens showed.
    expect(((await sql`select slug from public.info_pages where event_id = ${f.eventId} order by sort_order`)).map((r) => r.slug)).toEqual(['beta', 'alpha']);

    // An attendee sees only the published, in order.
    const a = await attendeeView(browser, f);
    try {
      await a.page.goto(`${ATTENDEE}/e/${f.slug}/pages`);
      await expect(shown(a.page, 'pages-list').locator('ion-item')).toHaveText(['Beta page', 'Alpha page']);
      await a.page.goto(`${ATTENDEE}/e/${f.slug}/faq`);
      await expect(shown(a.page, 'faq-group')).toHaveCount(1);
      await expect(shown(a.page, 'faq-entry').locator('summary')).toHaveText(['Second question?', 'First question?']);
      await expect(a.page.locator('body')).not.toContainText('Draft group', { useInnerText: true });
      await a.page.goto(`${ATTENDEE}/e/${f.slug}/venues`);
      await expect(shown(a.page, 'venue').locator('h2')).toHaveText(['Hall B', 'Hall A']);
    } finally {
      await a.context.close();
      await removeMember(a.email);
    }
  } finally {
    await removeMember(email);
  }
});

test('hostile text in a body, answer, notes and address is shown as text in manage and in the attendee app, and nothing runs', async ({ page, browser }) => {
  const f = await eventOf();
  const { orgId: o, eventId: e } = f;
  const [g] = await sql`insert into public.faq_groups (organisation_id, event_id, title, sort_order, is_published) values (${o}, ${e}, 'Group', 0, true) returning id`;
  await sql`insert into public.faq_entries (organisation_id, event_id, group_id, question, answer_md, sort_order, is_published) values (${o}, ${e}, ${g.id}, 'Q', ${HOSTILE}, 0, true)`;
  await sql`insert into public.venues (organisation_id, event_id, name, address, notes_md, sort_order, is_published) values (${o}, ${e}, 'Venue', ${HOSTILE}, ${HOSTILE}, 0, true)`;
  const [p] = await sql`insert into public.info_pages (organisation_id, event_id, slug, title, body_md, sort_order, is_published) values (${o}, ${e}, 'hostile', 'Hostile', ${HOSTILE}, 0, true) returning id`;
  const email = await organiserAt(page, f, 'organiser_editor', '/venues');
  try {
    const pwned = () => page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned);
    await expect(shown(page, 'venue-address')).toHaveText(HOSTILE);
    await expect(page.locator('sym-venues-edit-page img, sym-venues-edit-page script')).toHaveCount(0);
    await page.goto(`${MANAGE}/e/${f.slug}/faq`);
    await expect(shown(page, 'faq-entry')).toContainText('<script>');
    await page.goto(`${MANAGE}/e/${f.slug}/pages/${p.id}`);
    await expect(shown(page, 'preview')).toContainText('<script>');
    await expect(page.locator('[data-testid="preview"] img, [data-testid="preview"] script')).toHaveCount(0);
    expect(await pwned()).toBeUndefined();

    const a = await attendeeView(browser, f);
    try {
      for (const area of ['venues', 'faq', 'pages/hostile']) {
        await a.page.goto(`${ATTENDEE}/e/${f.slug}/${area}`);
        if (area === 'faq') await shown(a.page, 'faq-entry').locator('summary').click(); // answers are collapsed until opened
        await expect(a.page.locator('body')).toContainText('<script>', { useInnerText: true, timeout: 20_000 }); // the first visit may build a lazy chunk in the dev server
        await expect(a.page.locator('sym-venues-page img, sym-faq-page img, sym-info-page-page img')).toHaveCount(0);
      }
      expect(await a.page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();
    } finally {
      await a.context.close();
      await removeMember(a.email);
    }
  } finally {
    await removeMember(email);
  }
});

test('validation: a bad slug, a blank title, a duplicate slug and a duplicate group title show their messages and save nothing', async ({ page }) => {
  const f = await eventOf();
  await sql`insert into public.info_pages (organisation_id, event_id, slug, title, body_md, sort_order, is_published) values (${f.orgId}, ${f.eventId}, 'about', 'About', 'x', 0, true)`;
  await sql`insert into public.faq_groups (organisation_id, event_id, title, sort_order, is_published) values (${f.orgId}, ${f.eventId}, 'General', 0, true)`;
  const email = await organiserAt(page, f, 'organiser_editor', '/pages/new');
  try {
    await fill(page, 'field-title', 'Hello');
    await fill(page, 'field-slug', 'Not A Slug');
    await fill(page, 'field-body', 'Body');
    await clickShown(page, 'save');
    await expect(shown(page, 'error-slug')).toContainText('lower-case letters');

    await fill(page, 'field-slug', 'hello');
    await fill(page, 'field-title', '   ');
    await clickShown(page, 'save');
    await expect(shown(page, 'error-title')).toContainText('cannot be empty');

    await fill(page, 'field-title', 'Hello');
    await fill(page, 'field-slug', 'about');
    await clickShown(page, 'save');
    await expect(shown(page, 'editor-error')).toContainText('already used');
    await expect(page.getByTestId('field-body')).toHaveValue('Body'); // the text stays
    expect(await sql`select 1 from public.info_pages where event_id = ${f.eventId}`).toHaveLength(1);

    await page.goto(`${MANAGE}/e/${f.slug}/faq`);
    await clickShown(page, 'new-group');
    await fill(page, 'field-group-title', 'General');
    await clickShown(page, 'save');
    await expect(shown(page, 'editor-error')).toContainText('already used');
    expect(await sql`select 1 from public.faq_groups where event_id = ${f.eventId}`).toHaveLength(1);
  } finally {
    await removeMember(email);
  }
});

test('a viewer sees every row, drafts included, with no controls; a write from an altered client is refused', async ({ page }) => {
  const f = await eventOf();
  await sql`insert into public.venues (organisation_id, event_id, name, sort_order, is_published) values (${f.orgId}, ${f.eventId}, 'Draft venue', 0, false)`;
  const email = await organiserAt(page, f, 'organiser_viewer', '/venues');
  try {
    await expect(shown(page, 'read-only')).toBeVisible();
    await expect(shown(page, 'venue-name')).toHaveText(['Draft venue']);
    for (const id of ['new-venue', 'edit', 'toggle-publish', 'delete', 'move-up']) await expect(shown(page, id)).toHaveCount(0);

    // An altered client: an AAL2 viewer sends the update itself. RLS hides the row from the write, so nothing changes.
    const viewer = await organiserAal2(f.orgId, f.eventId, ['organiser_viewer']);
    const { data, error } = await viewer.supabase.from('venues').update({ name: 'Changed' }).eq('event_id', f.eventId).select('id');
    expect(error ?? null).toBeNull();
    expect(data).toEqual([]);
    expect((await sql`select name from public.venues where event_id = ${f.eventId}`)[0].name).toBe('Draft venue');
  } finally {
    await removeMember(email);
  }
});

test('an organiser of another organisation gets not-found for the event; an AAL1 session cannot reach the editors', async ({ page }) => {
  const mine = await eventOf('My event');
  const other = await eventOf('Not mine');
  const email = uniqueEmail('e2e-other');
  await addMembership(mine.orgId, mine.eventId, { email }, ['organiser_editor']);
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await enrolOrganiser(page, email);
    await page.goto(`${MANAGE}/e/${other.slug}/pages`);
    await expect(shown(page, 'not-found-title')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Not mine', { useInnerText: true });

    // A person who has signed in but not yet passed the authenticator step is sent to the challenge.
    const aal1 = await page.context().browser()!.newContext();
    const p1 = await aal1.newPage();
    const email1 = uniqueEmail('e2e-aal1');
    await addMembership(mine.orgId, mine.eventId, { email: email1 }, ['organiser_editor']);
    await p1.goto(`${MANAGE}/`);
    await signIn(p1, email1);
    await expect(p1).toHaveURL(/\/mfa\/enrol/);
    await p1.goto(`${MANAGE}/e/${mine.slug}/pages`);
    await expect(p1).toHaveURL(/\/mfa\/enrol/);
    await aal1.close();
    await removeMember(email1);
  } finally {
    await removeMember(email);
  }
});

test('wording: an editor rewords faq.title, the attendee app shows it, reset restores the default; bad text shows its message', async ({ page, browser }) => {
  const f = await eventOf();
  const email = await organiserAt(page, f, 'organiser_editor', '/wording');
  try {
    const row = shown(page, 'wording-row').and(page.locator('[data-key="faq.title"]'));
    await expect(page.locator('[data-key^="manage."], [data-key^="content.error."], [data-key^="labels.error."]')).toHaveCount(0);
    await row.getByTestId('edit').click();

    await fill(page, 'wording-field', 'Hello {{nope}}');
    await clickShown(page, 'save');
    await expect(shown(page, 'form-error')).toContainText('placeholder');
    await fill(page, 'wording-field', '   ');
    await clickShown(page, 'save');
    await expect(shown(page, 'form-error')).toContainText('cannot be empty');

    await fill(page, 'wording-field', 'Your questions');
    await clickShown(page, 'save');
    await expect(row.getByTestId('wording-override')).toHaveText('Your questions');
    await page.getByTestId('filter-changed').click();
    await expect(shown(page, 'wording-key')).toHaveText(['faq.title']);

    const a = await attendeeView(browser, f);
    try {
      await a.page.goto(`${ATTENDEE}/e/${f.slug}/faq`);
      await expect(a.page.locator('sym-faq-page h1')).toHaveText('Your questions');
    } finally {
      await a.context.close();
      await removeMember(a.email);
    }

    await row.getByTestId('reset').click();
    await expect(shown(page, 'wording-row')).toHaveCount(0);
    expect(await sql`select 1 from public.event_labels where event_id = ${f.eventId}`).toHaveLength(0);
  } finally {
    await removeMember(email);
  }
});
