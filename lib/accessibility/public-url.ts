import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0));
  }
  // Conservative prototype allowlist: globally routed IPv6 space only.
  return isIP(address) === 6 && /^[23]/i.test(address) && !address.toLowerCase().startsWith('2001:db8:');
}

export function parsePublicUrl(value: unknown): URL {
  if (typeof value !== 'string' || value.length > 2048 || /\s/.test(value.trim())) throw new Error('Enter a valid public website URL.');
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('Enter a full URL beginning with https:// or http://.'); }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      (url.port && !['80', '443'].includes(url.port)) || host === 'localhost' ||
      host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') ||
      (!isIP(host) && !host.includes('.')) || (isIP(host) && !isPublicAddress(host))) {
    throw new Error('Only public HTTP(S) webpages on standard ports can be scanned.');
  }
  url.hash = '';
  return url;
}

export async function resolvePublicUrl(value: unknown): Promise<{ url: URL; address: string }> {
  const url = parsePublicUrl(value);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
    throw new Error('The website resolves to an address this public-page prototype cannot scan.');
  }
  const address = addresses.find(item => isIP(item.address) === 4)?.address;
  if (!address) throw new Error('This prototype currently requires a public IPv4 destination.');
  return { url, address };
}
