import { expect, test } from '@playwright/test';
import { mockScanApi } from './report-fixture';

test('saved paths and legacy links reopen without submitting another scan', async ({ page }) => {
  let submissions = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/scans')) submissions++;
  });
  await mockScanApi(page);
  for (const path of ['/scan/e2e-scan', '/?scan=e2e-scan']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Accessibility report' })).toBeVisible();
    await expect(page.locator('dl')).toContainText('https://example.com/');
  }
  expect(submissions).toBe(0);
  await page.getByRole('button', { name: 'Start another scan' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByLabel('Website URL')).toBeFocused();
});

test('copy link reports clipboard success and failure accessibly', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => {
        if (sessionStorage.getItem('copy-fails')) throw new Error('Clipboard unavailable');
        sessionStorage.setItem('copied-report', value);
      },
    } });
  });
  await mockScanApi(page);
  await page.goto('/scan/e2e-scan');
  await page.getByRole('button', { name: 'Copy report link' }).click();
  await expect(page.getByRole('status')).toContainText('Report link copied.');
  expect(await page.evaluate(() => sessionStorage.getItem('copied-report'))).toBe('http://127.0.0.1:3400/scan/e2e-scan');
  await page.evaluate(() => sessionStorage.setItem('copy-fails', '1'));
  await page.getByRole('button', { name: 'Copy report link' }).click();
  await expect(page.getByRole('status')).toContainText('Could not copy automatically');
});

test('missing reports show errors and an explicit sample clears the live URL', async ({ page }) => {
  await page.route('**/api/scans**', route => route.fulfill({ status: 404,
    json: { error: { message: 'Scan not found' } } }));
  await page.goto('/scan/missing-report');
  await expect(page.locator('form').getByRole('alert')).toContainText('Scan not found');
  await expect(page.getByRole('heading', { name: 'Accessibility report' })).toHaveCount(0);
  await page.getByRole('button', { name: 'View sample report' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('status')).toContainText('Prototype sample results.');
  await expect(page.getByRole('button', { name: 'Copy report link' })).toHaveCount(0);
});

test('printing includes expanded findings and saved notes while retaining the screen filter', async ({ page }) => {
  await mockScanApi(page);
  await page.goto('/scan/e2e-scan');
  await page.getByLabel('Notes', { exact: true }).fill('Checked the navigation using only the keyboard.');
  await page.getByRole('button', { name: 'Save manual review' }).click();
  await expect(page.getByText('Manual review saved with this report.')).toBeVisible();
  await page.getByLabel('Filter by severity').selectOption('minor');
  await expect(page.getByText('No findings match this filter.')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('article')).toHaveCount(8);
  await expect(page.getByRole('heading', { name: 'Suggested fix', exact: true })).toHaveCount(8);
  await expect(page.getByRole('region', { name: 'Saved manual reviews' })).toContainText('Checked the navigation');
  await expect(page.getByLabel('Filter by severity')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Save manual review' })).toBeHidden();
  await expect(page.locator('section[aria-label="Complete printable findings"] details')).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByLabel('Filter by severity')).toHaveValue('minor');
  await expect(page.getByText('No findings match this filter.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Suggested fix', exact: true })).toHaveCount(0);
});
