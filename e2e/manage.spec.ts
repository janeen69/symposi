import { expect, test } from '@playwright/test';
import { totp } from '../tests/integration/harness';
import { newMember, removeMember, signIn } from './support';

test('an organiser sees nothing at AAL1 and the content after TOTP enrolment (AAL2)', async ({ page }) => {
  const email = await newMember('organiser_owner');
  try {
    await page.goto('http://localhost:4201/dev/smoke');
    await signIn(page, email);
    await expect(page.getByTestId('aal')).toHaveText('aal1/aal1');

    await page.getByTestId('counts').click();
    await expect(page.getByTestId('summary')).toHaveText('faq groups 0, entries 0, venues 0, pages 0');

    await page.getByTestId('enrol').click();
    const secret = await page.getByTestId('secret').innerText();
    await page.getByTestId('totp').fill(totp(secret));
    await page.getByTestId('verify-totp').click();
    await expect(page.getByTestId('aal')).toHaveText('aal2/aal2');

    await page.getByTestId('counts').click();
    await expect(page.getByTestId('summary')).toHaveText('faq groups 2, entries 3, venues 1, pages 1');
  } finally {
    await removeMember(email);
  }
});
