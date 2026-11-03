import chromium from '@sparticuz/chromium';
import { chromium as playwright } from 'playwright-core';
import { runAxeScan } from './axe-runner';
import { resolvePublicUrl } from './public-url';

// Hosting adapter: reuses Isaac's axe runner without changing its rule settings.
// One synchronous request avoids relying on a process-local job Map on Vercel.
export async function runHostedScan(value: string) {
  const { url, address } = await resolvePublicUrl(value);
  const hosted = process.env.VERCEL === '1';
  const browser = await playwright.launch(hosted ? {
    args: [...chromium.args, `--host-resolver-rules=MAP ${url.hostname} ${address}`,
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
    executablePath: await chromium.executablePath(),
    timeout: 20000,
  } : {
    executablePath: process.env.SCANLY_BROWSER_PATH || undefined,
    args: [`--host-resolver-rules=MAP ${url.hostname} ${address}`],
    timeout: 15000,
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', acceptDownloads: false });
    let skippedResources = 0;
    let requests = 0;
    await context.route('**/*', async route => {
      const request = route.request();
      let destination: URL;
      try { destination = new URL(request.url()); } catch { return route.abort(); }
      // Pin the destination DNS above and restrict subresources/redirects to the
      // validated host. This intentionally limits third-party widgets in the demo.
      if (++requests > 100 || destination.hostname !== url.hostname ||
          !['http:', 'https:'].includes(destination.protocol) ||
          (destination.port && !['80', '443'].includes(destination.port)) ||
          !['GET', 'HEAD'].includes(request.method())) {
        skippedResources++; return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    await page.routeWebSocket('**/*', socket => socket.close());
    const work = (async () => {
      const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 20000 });
      if (!response || response.status() >= 400) throw new Error('The website did not return a successful page.');
      await page.waitForTimeout(400);
      const raw = await runAxeScan(page);
      const normalize = (items: typeof raw.violations) => items.map(v => ({
        id: v.id, impact: v.impact, help: v.help, description: v.description,
        helpUrl: v.helpUrl, tags: v.tags, affectedNodes: v.nodes.length,
        htmlSnippets: v.nodes.map(node => node.html),
        targets: v.nodes.map(node => node.target.map(String)),
      }));
      return { url: raw.url, timestamp: raw.timestamp, totalViolations: raw.violations.length,
        violations: normalize(raw.violations), incomplete: normalize(raw.incomplete),
        scopeNote: `Single page at a desktop viewport. ${skippedResources} cross-host, non-GET, or excess resource requests were skipped. Dynamic interactions and third-party widgets require manual review.`,
      };
    })();
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error('The accessibility checks exceeded the demo time limit.')), 40000);
    })]);
  } finally {
    if (timeout) clearTimeout(timeout);
    await browser.close();
  }
}
