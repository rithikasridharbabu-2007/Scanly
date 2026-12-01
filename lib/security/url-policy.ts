import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isPublicAddress, parseScanUrl } from './validate-url';
export { isPublicAddress, parseScanUrl } from './validate-url';
import { LIMITS, ScanError } from './limits';

export type Resolver = (hostname: string) => Promise<{ address: string; family: number }[]>;
const resolveHost: Resolver = hostname => lookup(hostname, { all: true, verbatim: true });
const blocked = () => new ScanError('BLOCKED_URL', 'Only public HTTP/HTTPS destinations on ports 80 and 443 can be scanned');

/** Return a validated IP for the connection; callers must not resolve it again. */
export async function resolvePublicUrl(input: string, resolver: Resolver = resolveHost) {
  const url = parseScanUrl(input);
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const addresses = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] :
      await Promise.race([
        resolver(hostname),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new ScanError('DNS_TIMEOUT', 'Destination lookup timed out')), LIMITS.dnsMs); }),
      ]);
    if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw blocked();
    return { url, address: addresses[0].address, family: addresses[0].family };
  } catch (error) {
    if (error instanceof ScanError) throw error;
    throw new ScanError('DNS_FAILED', 'The destination could not be resolved');
  } finally { clearTimeout(timer); }
}
