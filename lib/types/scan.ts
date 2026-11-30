import { chromium } from 'playwright';
import { runAxeScan } from '../accessibility/axe-runner';
import type { AxeResults } from 'axe-core';
import { validateScanUrl, UrlValidationError } from '../security/validate-url';
import { createScanProxy } from '../security/scan-proxy';

export interface NormalizedViolation {
  id: string;
  impact: string | null | undefined;
  description: string;
  helpUrl: string;
  affectedNodes: number;
  htmlSnippets: string[];
}

export interface NormalizedScanResult {
  url: string;
  timestamp: string;
  totalViolations: number;
  violations: NormalizedViolation[];
}

/**
 * Transforms raw Axe-core output into a simplified schema.
 */
function normalizeResults(rawResults: AxeResults): NormalizedViolation[] {
  return rawResults.violations.map(violation => ({
    id: violation.id,
    impact: violation.impact,
    description: violation.description,
    helpUrl: violation.helpUrl,
    affectedNodes: violation.nodes.length,
    htmlSnippets: violation.nodes.map(node => node.html)
  }));
}

/**
 * Orchestrates the full scan process: Browser Setup -> Scan -> Normalization
 */
export async function performFullScan(url: string): Promise<NormalizedScanResult> {
  url = (await validateScanUrl(url)).toString();
  const proxy = await createScanProxy();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      proxy: { server: proxy.url },
      args: ['--proxy-bypass-list=<-loopback>', '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
    });
    const activeBrowser = browser;
    deadline = setTimeout(() => { void activeBrowser.close().catch(() => {}); }, 60000);
    const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
    await context.routeWebSocket(/.*/, socket => socket.close());
    const page = await context.newPage();
    // Start scanning once the document is loaded. Some sites keep analytics
    // or other background requests open indefinitely, so networkidle can hang.
    const response = await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    if (response?.headers()['x-scanly-blocked'] === '1') {
      throw new UrlValidationError('BLOCKED_URL', 'This URL cannot be scanned');
    }

    // 1. Delegate the actual scanning to axe-runner
    const rawResults = await runAxeScan(page);

    // 2. Normalize the raw data
    const normalizedViolations = normalizeResults(rawResults);

    // 3. Return the standardized output
    return {
      url: rawResults.url,
      timestamp: rawResults.timestamp,
      totalViolations: normalizedViolations.length,
      violations: normalizedViolations
    };
    
  } finally {
    clearTimeout(deadline);
    try { await browser?.close(); } finally { await proxy.close(); }
  }
}
