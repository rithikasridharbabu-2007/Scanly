import type { Page } from '@playwright/test';
import sample from '../data/sample-report.json';

/** Deterministic transport stubs for UI tests; scanner/SQLite tests are separate. */
export async function mockScanApi(page: Page, failure?: string) {
  const report = { ...sample, url: 'https://example.com/' };
  const scanId = 'e2e-scan';
  const reviews: { reviewId: string; checkName: string; status: string; notes: string }[] = [];
  await page.route('**/api/scans**', async route => {
    const request = route.request();
    if (new URL(request.url()).pathname.endsWith('/manual-reviews')) {
      if (request.method() === 'POST') {
        const review = { ...request.postDataJSON(), reviewId: 'review-' + reviews.length };
        reviews.push(review);
        return route.fulfill({ status: 201, json: review });
      }
      return route.fulfill({ json: { scanId, manualReviews: reviews } });
    }
    if (request.method() === 'POST') {
      await new Promise(resolve => setTimeout(resolve, 400));
      if (failure) return route.fulfill({ status: 503, json: { error: { message: failure } } });
      return route.fulfill({ status: 202, json: { scanId, requestedUrl: report.url, status: 'queued' } });
    }
    return route.fulfill({ json: { scanId, requestedUrl: report.url, status: 'completed', report, manualReviews: reviews } });
  });
}
