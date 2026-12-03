import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scannerApiOrigin, scannerDisconnected, disconnectedResponse } from '../../lib/hosting';
import nextConfig from '../../next.config';

test('scanner hosting accepts only a configured HTTPS origin', () => {
  assert.equal(scannerApiOrigin('https://scanner.example.org/'), 'https://scanner.example.org');
  for (const value of ['http://scanner.example.org', 'https://user:pass@scanner.example.org',
    'https://scanner.example.org/api', 'https://scanner.example.org/?secret=1', 'https://scanner.example.org/#x']) {
    assert.throws(() => scannerApiOrigin(value));
  }
});

test('Vercel without a backend is explicitly unavailable and a configured backend forwards all scan routes', async () => {
  const priorVercel = process.env.VERCEL;
  const priorOrigin = process.env.SCANLY_API_ORIGIN;
  try {
    delete process.env.SCANLY_API_ORIGIN;
    delete process.env.VERCEL;
    assert.equal(scannerDisconnected(), false);
    process.env.VERCEL = '1';
    assert.equal(scannerDisconnected(), true);
    const response = disconnectedResponse();
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'SCANNER_NOT_CONNECTED');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    process.env.SCANLY_API_ORIGIN = 'https://scanner.example.org';
    assert.equal(scannerDisconnected(), false);
    const rewrites = await nextConfig.rewrites!();
    assert.ok(!Array.isArray(rewrites));
    assert.deepEqual(rewrites.beforeFiles, [
      { source: '/api/scans', destination: 'https://scanner.example.org/api/scans' },
      { source: '/api/scans/:path*', destination: 'https://scanner.example.org/api/scans/:path*' },
    ]);
  } finally {
    if (priorVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = priorVercel;
    if (priorOrigin === undefined) delete process.env.SCANLY_API_ORIGIN; else process.env.SCANLY_API_ORIGIN = priorOrigin;
  }
});
