import { test, expect } from '@playwright/test';
import http from 'node:http';
import { isPublicAddress, parseScanUrl, validateScanUrl } from '../lib/security/validate-url';
import { createScanProxy } from '../lib/security/scan-proxy';

test('rejects malformed URLs, credentials, protocols, ports and local hostnames', () => {
  for (const url of ['', 'invalid', 'file:///etc/passwd', 'https://user:pass@example.com',
    'https://example.com:8080', 'http://localhost', 'http://foo.local', 'http://intranet',
    'https://example.com\n', 'https://example.com/' + 'a'.repeat(2048)]) {
    expect(() => parseScanUrl(url), url).toThrow();
  }
  expect(parseScanUrl('https://example.com:443/#test').href).toBe('https://example.com/');
});

test('blocks special addresses including alternative loopback encodings', async () => {
  for (const ip of ['0.0.0.0', '127.0.0.1', '10.1.1.1', '172.16.0.1', '192.168.1.1',
    '169.254.169.254', '100.100.100.200', '192.0.2.1', '198.18.0.1', '224.0.0.1',
    '::1', '::', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', '2002:7f00:1::']) {
    expect(isPublicAddress(ip), ip).toBe(false);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) expect(isPublicAddress(ip)).toBe(true);
  for (const url of ['http://2130706433', 'http://0x7f000001', 'http://127.1', 'http://[::1]']) {
    await expect(validateScanUrl(url)).rejects.toThrow();
  }
});

test('proxy blocks HTTP and HTTPS connections to private destinations', async () => {
  for (const target of ['http://127.0.0.1/', 'http://169.254.169.254/', 'http://[::1]/']) {
    const proxy = await createScanProxy();
    const endpoint = new URL(proxy.url);
    try {
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const req = http.get({ hostname: endpoint.hostname, port: endpoint.port, path: target }, res => {
          res.resume(); resolve(res.statusCode);
        });
        req.on('error', reject);
      });
      expect(status).toBe(403);
    } finally { await proxy.close(); }
  }
  const proxy = await createScanProxy();
  const endpoint = new URL(proxy.url);
  try {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = http.request({ hostname: endpoint.hostname, port: endpoint.port, method: 'CONNECT', path: '127.0.0.1:443' });
      req.on('connect', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
      req.on('error', reject); req.end();
    });
    expect(status).toBe(403);
  } finally { await proxy.close(); }
});
