import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ScanQueue, LEASE_MS } from '../../lib/queue/scan-queue';
import { LIMITS, ScanError } from '../../lib/security/limits';
import { buildScanReport } from '../../lib/accessibility/rule-catalog';
import { resolvePublicUrl } from '../../lib/security/url-policy';
import { readJsonBody } from '../../lib/security/request-body';
import { runScan } from '../../lib/workers/run-scan';
import type { NormalizedScanResult } from '../../lib/accessibility/scanner';

const finding = { id: 'image-alt', impact: 'critical', description: 'Missing alt text', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt', affectedNodes: 1, htmlSnippets: ['<img src="image.png">'], help: 'Images need alternate text', tags: ['wcag2a', 'wcag111'], affectedElements: [{ target: ['#photo'], html: '<img src="image.png">' }] };
const result: NormalizedScanResult = { url: 'https://example.com/', timestamp: '2026-12-01T12:00:00.000Z', totalViolations: 1, violations: [finding], manualReviewFindings: [{ ...finding, id: 'color-contrast', impact: 'serious' }] };

test('durable results retain engine metadata, explanations and manual reviews after reopening', () => {
  const directory = mkdtempSync(join(tmpdir(), 'scanly-queue-'));
  const filename = join(directory, 'scans.sqlite');
  try {
    let queue = new ScanQueue(filename);
    const scan = queue.enqueue(result.url); const job = queue.claim()!;
    assert.equal(job.scanId, scan.scanId);
    assert.equal(queue.complete(job, result), true);
    queue.addManualReview(scan.scanId, { checkName: 'Keyboard navigation', status: 'passed', notes: 'All controls reachable.' });
    queue.close(); queue = new ScanQueue(filename);
    try {
      const saved = queue.get(scan.scanId)!;
      assert.equal(saved.status, 'completed');
      assert.deepEqual(saved.result!.violations[0].affectedElements, finding.affectedElements);
      assert.deepEqual(saved.result!.violations[0].tags, finding.tags);
      const report = buildScanReport(saved.result!);
      assert.equal(report.violations[0].impact, finding.impact);
      assert.equal(report.needsReview.length, 1);
      assert.equal(report.needsReview[0].resultType, 'needs_review');
      assert.equal(report.summary.critical, 1);
      assert.equal(saved.manualReviews[0].notes, 'All controls reachable.');
    } finally { queue.close(); }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('two queue connections respect the global concurrency limit and lease fencing', () => {
  const directory = mkdtempSync(join(tmpdir(), 'scanly-workers-'));
  const filename = join(directory, 'scans.sqlite');
  const first = new ScanQueue(filename), second = new ScanQueue(filename);
  try {
    for (let i = 0; i < 3; i++) first.enqueue(result.url, 1000 + i);
    const a = first.claim(2000)!, b = second.claim(2000)!;
    assert.notEqual(a.scanId, b.scanId);
    assert.equal(first.claim(2001), null, 'a third worker must not exceed the two-job limit');
    assert.equal(first.heartbeat(a, 3000), true);
    assert.equal(second.complete({ ...a, leaseToken: 'stale' }, result, 3001), false);
    assert.equal(first.complete(a, result, 3001), true);
    assert.ok(second.claim(3002));
  } finally { first.close(); second.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('lost workers are retried and stale workers cannot overwrite reassigned scans', () => {
  const queue = new ScanQueue(':memory:');
  try {
    const scan = queue.enqueue(result.url, 1000);
    const old = queue.claim(2000)!;
    const retried = queue.claim(2000 + LEASE_MS + 1)!;
    assert.equal(retried.scanId, scan.scanId); assert.notEqual(retried.leaseToken, old.leaseToken);
    assert.equal(queue.complete(old, result, 2000 + LEASE_MS + 2), false);
    assert.equal(queue.complete(retried, result, 2000 + LEASE_MS + 3), true);
  } finally { queue.close(); }
});

test('queue capacity and queue-wait expiry are enforced', () => {
  const queue = new ScanQueue(':memory:');
  try {
    const first = queue.enqueue(result.url, 1000);
    for (let i = 1; i < LIMITS.activeScans; i++) queue.enqueue(result.url, 1000);
    assert.throws(() => queue.enqueue(result.url, 1001), (e: unknown) => e instanceof ScanError && e.code === 'QUEUE_FULL');
    assert.equal(queue.get(first.scanId, 1000 + LIMITS.queueWaitMs)!.error?.code, 'QUEUE_TIMEOUT');
    assert.equal(queue.enqueue(result.url, 1001 + LIMITS.queueWaitMs).status, 'queued');
  } finally { queue.close(); }
});

test('version-one databases migrate without losing existing findings', () => {
  const directory = mkdtempSync(join(tmpdir(), 'scanly-migration-'));
  const filename = join(directory, 'scans.sqlite');
  try {
    const queue = new ScanQueue(filename); const scan = queue.enqueue(result.url); const job = queue.claim()!;
    queue.complete(job, result); queue.close();
    const old = new DatabaseSync(filename);
    old.exec('ALTER TABLE findings DROP COLUMN help; ALTER TABLE findings DROP COLUMN tags_json; ALTER TABLE findings DROP COLUMN affected_elements_json; PRAGMA user_version = 1;'); old.close();
    const migrated = new ScanQueue(filename);
    try { const loaded = migrated.get(scan.scanId)!; assert.equal(loaded.result!.violations[0].id, 'image-alt'); assert.deepEqual(loaded.result!.violations[0].tags, []); assert.equal(buildScanReport(loaded.result!).needsReview.length, 1); }
    finally { migrated.close(); }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('mixed public/private DNS answers and disguised private hosts are rejected', async () => {
  const resolver = async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }];
  await assert.rejects(resolvePublicUrl('https://example.com', resolver), (e: unknown) => e instanceof ScanError && e.code === 'BLOCKED_URL');
  for (const input of ['http://0x7f000001', 'http://2130706433', 'https://example.com\n', 'https://a.lan', 'https://user:pass@example.com']) {
    await assert.rejects(resolvePublicUrl(input));
  }
});

test('streamed oversized requests are rejected even without a content-length header', async () => {
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(LIMITS.bodyBytes + 1)); controller.close(); } });
  const request = new Request('http://localhost/api/scans', { method: 'POST', body, duplex: 'half' } as RequestInit);
  await assert.rejects(readJsonBody(request), (e: unknown) => e instanceof ScanError && e.code === 'BODY_TOO_LARGE');
});

test('the supervisor enforces its deadline independently of the browser process', {
  skip: process.platform === 'darwin' && !process.env.CI ? 'The local macOS executor blocks ps and process-group supervision; exercised on Linux CI.' : false,
}, async () => {
  await assert.rejects(runScan('https://example.com', undefined, 1), (e: unknown) => e instanceof ScanError && e.code === 'SCAN_TIMEOUT');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(runScan('https://example.com', controller.signal), (e: unknown) => e instanceof ScanError && e.code === 'SCAN_CANCELLED');
});
