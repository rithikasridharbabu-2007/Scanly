import { expect, test } from '@playwright/test';
import axe from 'axe-core';
import type { AxeResults, Result } from 'axe-core';
import { runAxeScan } from '../lib/accessibility/axe-runner';
import {
  buildScanReport,
  getCatalogEntry,
  listCoveredRules,
  type ExplainedViolation,
  type ScannerResult,
  type ScannerViolation,
} from '../lib/accessibility/rule-catalog';

// A page that breaks most of the catalog's rules on purpose.
const BROKEN_PAGE = `<!doctype html><html><head></head><body>
  <main>
    <h1>Club page</h1>
    <h3>Skipped a heading level</h3>
    <img src="data:image/png;base64,AA==">
    <button></button>
    <a href="/events"></a>
    <input type="text">
    <p style="color:#aaaaaa;background:#ffffff">Low contrast text</p>
    <p style="color:#777777;background-image:linear-gradient(#ffffff,#eeeeee)">Text on a gradient</p>
  </main>
</body></html>`;

// Scanner output with every field axe-core provides (what the scanner will send
// once WCAG tags, element details and needs-review findings are added).
function fullScannerResult(raw: AxeResults): ScannerResult {
  const convert = (r: Result): ScannerViolation => ({
    id: r.id,
    impact: r.impact,
    help: r.help,
    description: r.description,
    helpUrl: r.helpUrl,
    tags: r.tags,
    affectedNodes: r.nodes.length,
    affectedElements: r.nodes.map(node => ({
      target: node.target.map(String),
      html: node.html,
      failureSummary: node.failureSummary,
    })),
  });
  return {
    url: raw.url,
    timestamp: raw.timestamp,
    totalViolations: raw.violations.length,
    violations: raw.violations.map(convert),
    incomplete: raw.incomplete.map(convert),
  };
}

// Scanner output in today's shape (lib/types/scan.ts): no tags, HTML snippets only.
function currentScannerResult(raw: AxeResults): ScannerResult {
  return {
    url: raw.url,
    timestamp: raw.timestamp,
    totalViolations: raw.violations.length,
    violations: raw.violations.map(v => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      helpUrl: v.helpUrl,
      affectedNodes: v.nodes.length,
      htmlSnippets: v.nodes.map(node => node.html),
    })),
  };
}

function expectSameFacts(finding: ExplainedViolation, original: Result) {
  expect(finding.ruleId).toBe(original.id);
  expect(finding.impact).toBe(original.impact ?? null);
  expect(finding.helpUrl).toBe(original.helpUrl);
  expect(finding.explanation.sourceUrl).toBe(original.helpUrl);
}

test.describe('explanation layer keeps axe-core facts unchanged', () => {
  let raw: AxeResults;

  test.beforeEach(async ({ page }) => {
    await page.setContent(BROKEN_PAGE);
    raw = await runAxeScan(page);
  });

  test('the fixture triggers the catalog rules it is meant to', () => {
    const ids = raw.violations.map(v => v.id);
    expect(ids).toEqual(expect.arrayContaining([
      'image-alt', 'button-name', 'link-name', 'label', 'html-has-lang', 'document-title',
    ]));
  });

  test('rule IDs, impact, WCAG tags, affected elements and help links are unchanged', () => {
    const report = buildScanReport(fullScannerResult(raw));

    expect(report.violations).toHaveLength(raw.violations.length);
    report.violations.forEach((finding, i) => {
      const original = raw.violations[i];
      expectSameFacts(finding, original);
      expect(finding.wcagTags).toEqual(original.tags);
      expect(finding.affectedElements).toEqual(original.nodes.map(node => ({
        target: node.target.map(String),
        html: node.html,
        failureSummary: node.failureSummary,
      })));
    });
  });

  test('also works with the scanner output in its current shape', () => {
    const report = buildScanReport(currentScannerResult(raw));

    expect(report.violations).toHaveLength(raw.violations.length);
    report.violations.forEach((finding, i) => {
      const original = raw.violations[i];
      expectSameFacts(finding, original);
      expect(finding.affectedElements.map(el => el.html)).toEqual(original.nodes.map(n => n.html));
    });
  });

  test('the scanner output object itself is never modified', () => {
    const input = fullScannerResult(raw);
    const before = structuredClone(input);
    buildScanReport(input);
    expect(input).toEqual(before);
  });

  test('confirmed violations and needs-review findings stay in separate lists', () => {
    const report = buildScanReport(fullScannerResult(raw));

    expect(report.violations.map(f => f.ruleId)).toEqual(raw.violations.map(v => v.id));
    expect(report.needsReview.map(f => f.ruleId)).toEqual(raw.incomplete.map(v => v.id));
    expect(report.violations.every(f => f.resultType === 'violation')).toBe(true);
    expect(report.needsReview.every(f => f.resultType === 'needs_review')).toBe(true);
    expect(report.needsReview.every(f => f.explanation.manualCheckNeeded)).toBe(true);
    expect(report.summary.needsReview).toBe(raw.incomplete.length);

    const counted = report.summary.critical + report.summary.serious + report.summary.moderate + report.summary.minor;
    expect(counted).toBe(raw.violations.length);
  });

  test('every finding gets guidance: catalog text for known rules, axe-core text otherwise', () => {
    const report = buildScanReport(fullScannerResult(raw));

    for (const finding of [...report.violations, ...report.needsReview]) {
      expect(finding.explanation.plainTitle).toBeTruthy();
      expect(finding.explanation.suggestedFix).toBeTruthy();
      const expected = getCatalogEntry(finding.ruleId) ? 'pending_review' : 'fallback';
      expect(finding.explanation.reviewStatus).toBe(expected);
    }
    expect(report.explanationsAvailable).toBe(true);
  });
});

test('a rule missing from the catalog falls back to axe-core text without changing facts', () => {
  const report = buildScanReport({
    url: 'https://example.com/',
    timestamp: '2026-11-17T00:00:00.000Z',
    totalViolations: 1,
    violations: [{
      id: 'some-future-rule',
      impact: 'serious',
      description: 'Engine description',
      helpUrl: 'https://example.com/help',
      htmlSnippets: ['<div></div>'],
    }],
  });
  const [finding] = report.violations;

  expect(finding.ruleId).toBe('some-future-rule');
  expect(finding.impact).toBe('serious');
  expect(finding.helpUrl).toBe('https://example.com/help');
  expect(finding.affectedElements).toEqual([{ target: [], html: '<div></div>' }]);
  expect(finding.explanation.reviewStatus).toBe('fallback');
  expect(finding.explanation.plainLanguageSummary).toBe('Engine description');
  expect(finding.explanation.whoIsAffected).toEqual([]);
});

test('catalog entries match the installed axe-core version', () => {
  const installed = axe.version.split('.').slice(0, 2).join('.');
  const rules = axe.getRules();

  expect(listCoveredRules().length).toBeGreaterThanOrEqual(8);
  for (const ruleId of listCoveredRules()) {
    const entry = getCatalogEntry(ruleId)!;
    const rule = rules.find(r => r.ruleId === ruleId);

    expect(rule, `${ruleId} no longer exists in axe-core ${axe.version}`).toBeDefined();
    expect(entry.sourceUrl).toBe(`https://dequeuniversity.com/rules/axe/${installed}/${ruleId}`);

    // WCAG criteria must be exactly the ones axe-core tags the rule with.
    const fromAxe = rule!.tags
      .filter(tag => /^wcag\d{3,}$/.test(tag))
      .map(tag => tag.slice(4).split('').join('.'));
    expect(entry.wcagCriteria.map(c => c.id), `${ruleId} WCAG criteria`).toEqual(fromAxe);
    expect(entry.isBestPractice, `${ruleId} best-practice flag`).toBe(rule!.tags.includes('best-practice'));

    for (const field of ['plainTitle', 'plainLanguageSummary', 'whyItMatters', 'suggestedFix'] as const) {
      expect(entry[field], `${ruleId}.${field}`).toBeTruthy();
    }
    expect(entry.whoIsAffected.length, `${ruleId}.whoIsAffected`).toBeGreaterThan(0);
    expect(entry.exampleFix?.before && entry.exampleFix?.after, `${ruleId}.exampleFix`).toBeTruthy();
  }
});

test('durable scan API preserves engine facts, manual findings and saved reviews', async ({ request, page }) => {
  const { ScanQueue } = await import('../lib/queue/scan-queue');
  const { normalizeResults } = await import('../lib/accessibility/scanner');
  await page.setContent(BROKEN_PAGE);
  const raw = await runAxeScan(page);
  const result = {
    url: 'https://example.com/', timestamp: raw.timestamp,
    totalViolations: raw.violations.length,
    violations: normalizeResults(raw.violations),
    manualReviewFindings: normalizeResults(raw.incomplete),
  };
  const started = await request.post('/api/scans', { data: { url: result.url } });
  expect(started.status()).toBe(202);
  const { scanId } = await started.json();
  const queue = new ScanQueue(process.env.SCANLY_TEST_DB_PATH!);
  try {
    const job = queue.claim()!;
    expect(job.scanId).toBe(scanId);
    expect(queue.complete(job, result)).toBe(true);
  } finally { queue.close(); }
  const response = await request.get(`/api/scans?scanId=${scanId}`);
  expect(response.status()).toBe(200);
  const saved = await response.json();
  expect(saved.status).toBe('completed');
  expect(saved.report.violations).toHaveLength(raw.violations.length);
  expect(saved.report.needsReview).toHaveLength(raw.incomplete.length);
  saved.report.violations.forEach((finding: ExplainedViolation, index: number) => {
    expectSameFacts(finding, raw.violations[index]);
    expect(finding.wcagTags).toEqual(raw.violations[index].tags);
    expect(finding.affectedElements.map(e => e.target)).toEqual(raw.violations[index].nodes.map(n => n.target.map(String)));
  });
  const review = await request.post(`/api/scans/${scanId}/manual-reviews`, {
    data: { checkName: 'Keyboard navigation', status: 'passed', notes: 'Checked the fixture manually.' },
  });
  expect(review.status()).toBe(201);
  const reopened = await (await request.get(`/api/scans?scanId=${scanId}`)).json();
  expect(reopened.manualReviews[0].notes).toBe('Checked the fixture manually.');
});
