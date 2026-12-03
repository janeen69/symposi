import { expect, test } from '@playwright/test';
import { newMember, removeMember, signIn } from './support';

test('an attendee signs in by emailed code and reads the event content; hostile Markdown stays inert', async ({ page }) => {
  const email = await newMember('attendee');
  try {
    const dialogs: string[] = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));

    await page.goto('http://localhost:4200/dev/smoke');
    await signIn(page, email);
    await page.getByTestId('load').click();

    const faq = page.getByTestId('faq');
    await expect(faq.locator('details')).toHaveCount(3);
    await expect(page.getByTestId('venues')).toContainText('The Grand Hall');
    await expect(page.getByTestId('pages')).toContainText('Network:');

    // Organiser-written text can only ever be text.
    await expect(faq.locator('script, img')).toHaveCount(0);
    await expect(page.locator('a[href^="javascript"]')).toHaveCount(0);
    await expect(faq).toContainText('<script>');
    expect(await page.evaluate(() => (window as unknown as { __pwned?: boolean }).__pwned)).toBeUndefined();
    expect(dialogs).toEqual([]);
    expect(problems).toEqual([]);
  } finally {
    await removeMember(email);
  }
});

test('a signed-out visitor sees no event content', async ({ page }) => {
  await page.goto('http://localhost:4200/dev/smoke');
  await expect(page.getByTestId('status')).toHaveText('signed out');
  await expect(page.getByTestId('faq')).toHaveCount(0);
});
