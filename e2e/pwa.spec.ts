import { expect, test } from '@playwright/test';

// The production build served statically on 4300: service worker, manifest and offline shell.
test('the attendee app registers a service worker and renders offline', async ({ page, context }) => {
  await page.goto('http://127.0.0.1:4300/');
  await expect(page.locator('ion-app')).toBeAttached();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // the worker controls the page from the next load
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  const manifest = await page.request.get('http://127.0.0.1:4300/manifest.webmanifest');
  expect(manifest.ok()).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('ion-app')).toBeAttached();
  await expect(page.locator('ion-content')).toContainText('Attendee app scaffold');
});
