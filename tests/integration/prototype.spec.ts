import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { explainScannerResult, getCatalogEntry, listCoveredRules } from '../../lib/accessibility/rule-catalog';
import { counts, normalizeLive, sampleReport } from '../../lib/demo/report';
import { isPublicAddress, parsePublicUrl } from '../../lib/accessibility/public-url';
import { POST } from '../../src/app/api/audit/route';

test('unit: teammate catalog preserves scanner facts and pending review', () => {
  expect(listCoveredRules()).toHaveLength(8);
  const observed = { id: 'image-alt', impact: 'serious', description: 'Actual scanner description', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt', tags: ['wcag111'], htmlSnippets: ['<img class="observed">'] };
  const result = explainScannerResult({ url: 'https://example.com/', timestamp: new Date().toISOString(), totalViolations: 1, violations: [observed], incomplete: [{ ...observed, id: 'color-contrast' }] });
  expect(result.violations[0].impact).toBe('serious');
  expect(result.violations[0].wcagTags).toEqual(['wcag111']);
  expect(result.violations[0].explanation.reviewStatus).toBe('pending_review');
  expect(result.needsReview[0].resultType).toBe('needs_review');
  expect(result.needsReview[0].explanation.plainLanguageSummary).toContain("couldn't measure");
  expect(getCatalogEntry('heading-order')?.isBestPractice).toBe(true);
});

test('unit: report adapter uses teammate guidance and actual evidence', () => {
  const result = normalizeLive({ url: 'https://example.com/', timestamp: new Date().toISOString(), totalViolations: 1,
    violations: [{ id: 'image-alt', impact: 'critical', description: 'Observed issue', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt', affectedNodes: 1, htmlSnippets: ['<img class="real">'], targets: [['img.real']] }],
    incomplete: [{ id: 'color-contrast', impact: 'serious', description: 'Inconclusive', helpUrl: '', htmlSnippets: ['<p>Review</p>'] }],
  });
  expect(result.findings).toHaveLength(1); expect(result.needsReview).toHaveLength(1);
  expect(counts(result.findings).serious).toBe(0);
  expect(result.findings[0].title).toBe(getCatalogEntry('image-alt')?.plainTitle);
  expect(result.findings[0].selector).toBe('img.real'); expect(result.findings[0].html).toContain('class="real"');
  expect(result.findings[0].reviewStatus).toBe('pending_review');
});

test('unit: unknown rules, null impact, empty and malformed results remain honest', () => {
  const base = { url: 'https://example.com/', timestamp: new Date().toISOString(), totalViolations: 1 };
  const result = normalizeLive({ ...base, violations: [{ id: 'unknown', impact: null, description: 'Original description', helpUrl: 'javascript:alert(1)', htmlSnippets: ['<script>untrusted()</script>'] }] });
  expect(result.findings[0].reviewStatus).toBe('fallback'); expect(result.findings[0].severity).toBe('unrated');
  expect(result.findings[0].wcagUrl).toBeUndefined();
  expect(normalizeLive({ ...base, violations: [] }).findings).toHaveLength(0);
  expect(() => normalizeLive({} as never)).toThrow();
});

test('unit: sample fixture is explicit and contains all six required examples', () => {
  const result = sampleReport('https://example.com/');
  expect(result.source).toBe('sample'); expect(result.findings).toHaveLength(6);
  expect(result.findings.map(f => f.id)).toEqual(expect.arrayContaining(['image-alt', 'label', 'color-contrast', 'button-name', 'heading-order', 'scanly-keyboard-interactive']));
  expect(result.findings.find(f => f.id === 'image-alt')?.reviewStatus).toBe('pending_review');
});

test('unit: public URL validation blocks local and non-web destinations', () => {
  for (const value of ['', 'example.com', 'ftp://example.com', 'http://localhost', 'http://127.1', 'http://[::1]', 'http://[::ffff:127.0.0.1]', 'http://169.254.169.254', 'http://10.0.0.1', 'http://172.16.0.1', 'http://192.168.1.1', 'https://example.com:8080', 'https://user:pass@example.com', 'https://exa mple.com']) expect(() => parsePublicUrl(value)).toThrow();
  expect(parsePublicUrl('https://example.com/#fragment').href).toBe('https://example.com/');
  expect(isPublicAddress('8.8.8.8')).toBe(true); expect(isPublicAddress('100.64.0.1')).toBe(false);
  expect(isPublicAddress('fd00::1')).toBe(false); expect(isPublicAddress('2001:db8::1')).toBe(false);
});

test('unit: audit endpoint rejects invalid requests before launching a browser', async () => {
  for (const body of ['{', JSON.stringify({ url: 'http://localhost' }), JSON.stringify({ url: 42 }), JSON.stringify({})]) {
    const response = await POST(new Request('http://localhost/api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }));
    expect(response.status).toBe(400); expect((await response.json()).error.code).toBe('INVALID_URL');
  }
});

test('browser: team frontend, sample report, severity filters, pending review, and reset', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Scan website' }).click();
  await expect(page.locator('#url-error')).toBeVisible();
  await page.getByLabel('Sample demo', { exact: true }).check();
  await page.getByLabel('Website URL', { exact: true }).fill('https://example.com');
  await page.getByRole('button', { name: 'Scan website' }).click();
  await expect(page.getByText('Local sample dataset', { exact: true })).toBeVisible();
  await expect(page.locator('.issue-card')).toHaveCount(6);
  await page.locator('.filters button').filter({ hasText: 'critical' }).click();
  await expect(page.locator('.issue-card')).toHaveCount(3);
  await page.locator('summary').first().press('Enter');
  await expect(page.getByText('Pending team review', { exact: false }).first()).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Start another scan' }).click();
  await expect(page.getByLabel('Website URL', { exact: true })).toBeFocused();
});

test('browser: unavailable live scanner selects an honest sample fallback', async ({ page }) => {
  await page.route('**/api/audit', route => route.fulfill({ status: 503, json: { error: { message: 'Scanner unavailable during test.' } } }));
  await page.goto('/'); await page.getByLabel('Website URL', { exact: true }).fill('https://example.com');
  await page.getByRole('button', { name: 'Scan website' }).click();
  await expect(page.getByText('Local sample dataset', { exact: true })).toBeVisible();
  await expect(page.getByText('Submitted URL · not scanned', { exact: true })).toBeVisible();
  await expect(page.locator('.issue-card')).toHaveCount(6);
});
