import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Separate containers and volume: never restart the developer's normal stack.
const cwd = fileURLToPath(new URL('../', import.meta.url));
const port = process.env.SCANLY_TEST_PORT || '3105';
const env = { ...process.env, SCANLY_PORT: port };
const base = `http://127.0.0.1:${port}`;
const compose = (...args) => execFileSync('docker', ['compose', '-p', 'scanly-smoke', ...args],
  { cwd, env, stdio: 'inherit', timeout: 180_000 });
// Keep Node alive while fetch waits on startup/restart connections. Its connection
// and AbortSignal timers can otherwise leave top-level await without a live handle.
const keepAlive = setInterval(() => {}, 1000);

async function ready() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2000) })).ok) return; } catch {}
    await delay(1000);
  }
  throw new Error('Web service did not become ready');
}

async function request(path, status, body) {
  const response = await fetch(base + path, {
    ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}`);
  return result;
}

try {
  compose('down', '--remove-orphans');
  compose('up', '-d', '--no-build', 'web');
  await ready();
  for (const url of ['http://localhost', 'http://127.0.0.1', 'http://10.0.0.1',
    'http://169.254.169.254', 'http://[::1]', 'http://2130706433',
    'file:///etc/passwd', 'https://example.com:8080']) {
    const blocked = await request('/api/scans', 400, { url });
    assert.equal(blocked.error.code, 'BLOCKED_URL');
  }
  console.log('PASS: API rejects private and invalid destinations');
  const scans = [];
  for (let i = 0; i < 3; i++) {
    const scan = await request('/api/scans', 202, { url: 'https://example.com' });
    assert.equal(scan.status, 'queued');
    scans.push(scan.scanId);
  }
  for (const id of scans) assert.equal((await request(`/api/scans?scanId=${id}`, 200)).status, 'queued');
  console.log('PASS: API durably queues scans while worker is stopped');
  compose('up', '-d', '--no-build', 'worker');
  const completed = [];
  for (const id of scans) {
    const deadline = Date.now() + 120_000;
    let scan;
    do {
      scan = await request(`/api/scans?scanId=${id}`, 200);
      assert.notEqual(scan.status, 'failed', JSON.stringify(scan.error));
      if (scan.status === 'completed') break;
      await delay(1000);
    } while (Date.now() < deadline);
    assert.equal(scan.status, 'completed', `Scan ${id} did not complete`);
    assert.ok(Array.isArray(scan.result.violations));
    assert.ok(Array.isArray(scan.result.manualReviewFindings));
    assert.ok(scan.startedAt && scan.finishedAt);
    completed.push(scan);
  }
  console.log('PASS: sandboxed Chromium completes all three queued scans');
  const id = scans[0];
  const review = await request(`/api/scans/${id}/manual-reviews`, 201,
    { checkName: 'Docker smoke test', status: 'needs_review', notes: 'Verify persistence across container restart' });
  compose('restart', 'web', 'worker');
  await ready();
  const restored = await request(`/api/scans?scanId=${id}`, 200);
  assert.equal(restored.status, 'completed');
  assert.deepEqual(restored.result, completed[0].result);
  assert.ok(restored.manualReviews.some(item => item.reviewId === review.reviewId));
  console.log('PASS: scan results and manual reviews survive container restart');
} catch (error) {
  try { compose('logs', '--tail=100', 'web', 'worker'); } catch {}
  throw error;
} finally {
  // Preserve the smoke-test volume for inspection; do not remove saved data.
  try { compose('down', '--remove-orphans'); } finally { clearInterval(keepAlive); }
}
