import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { LIMITS, ScanError } from './limits';

export class UrlValidationError extends ScanError {
  constructor(code: string, message: string) { super(code, message); }
}

const denied = new BlockList();
for (const [ip, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
  ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) denied.addSubnet(ip, prefix, 'ipv4');
// Only native global-unicast IPv6 is accepted; exclude special-use ranges.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [ip, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  denied.addSubnet(ip, prefix, 'ipv6');
}

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !denied.check(ip, 'ipv4');
  return family === 6 && globalV6.check(ip, 'ipv6') && !denied.check(ip, 'ipv6');
}

export function parseScanUrl(input: unknown): URL {
  if (typeof input !== 'string' || !input.trim()) throw new UrlValidationError('MISSING_URL', 'A "url" is required');
  if (input.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(input)) {
    throw new UrlValidationError('INVALID_URL', 'URL contains invalid characters or exceeds 2048 characters');
  }
  let url: URL;
  try { url = new URL(input); } catch { throw new UrlValidationError('INVALID_URL', 'The URL is invalid'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) {
    throw new UrlValidationError('BLOCKED_URL', 'Only HTTP/HTTPS URLs on their default ports without credentials are allowed');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || /\.(localhost|local|internal|home|lan)$/.test(host) || (!isIP(host) && !host.includes('.'))) {
    throw new UrlValidationError('BLOCKED_URL', 'This URL cannot be scanned');
  }
  url.hash = '';
  return url;
}

export async function resolvePublicHost(host: string): Promise<string> {
  host = host.replace(/^\[|\]$/g, '');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const addresses = isIP(host) ? [{ address: host }] : await Promise.race([
      lookup(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('DNS timeout')), LIMITS.dnsMs); }),
    ]);
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
      throw new UrlValidationError('BLOCKED_URL', 'This URL cannot be scanned');
    }
    return addresses[0].address;
  } catch (error) {
    if (error instanceof UrlValidationError) throw error;
    throw new UrlValidationError('INVALID_URL', 'The hostname could not be resolved');
  } finally { clearTimeout(timer); }
}

export async function validateScanUrl(input: unknown): Promise<URL> {
  const url = parseScanUrl(input);
  await resolvePublicHost(url.hostname);
  return url;
}
