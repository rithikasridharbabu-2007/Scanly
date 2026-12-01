# December 1 integration

This release combines the original commits from PRs #14 (persistent queue/worker), #15 (accessibility testing), #16 (URL protection), and #17 (explanation reports). Each contributor's history is retained. PR #13 was already closed and superseded by #15.

## Integration fixes

- Keep the durable worker from #14 and apply #16's stricter URL parsing and IP classification to its bounded, IP-pinned proxy. Retain the original security entry points as compatibility wrappers.
- Correct the SQL alias in the running-job count so no more than two workers can hold jobs concurrently. Regression tests use independent database connections.
- Preserve `help`, WCAG tags, selectors, HTML and failure summaries through normalization and SQLite. Schema version 2 migrates the earlier database without deleting its findings or reviews.
- Map the worker's `manualReviewFindings` to the explanation report's `needsReview` list. Completed GET responses include both original results and explanations.
- Restore the official Playwright v1.64.1 seccomp profile referenced by Compose. Store runtime SQLite files under `/app/storage` so the volume does not hide the application's static explanation catalog.
- Load `.env.local` for both web and worker commands, preventing the two processes from accidentally using different databases.

## Interface

The frontend submits `POST /api/scans`, polls queued/running jobs, displays actual reports, reopens saved report links, filters severity, expands affected-element/fix details, and saves manual-review notes. It handles validation, unavailable services and failed scans without substituting fabricated live results.

The optional **View sample report** button loads local JSON with six example findings and two manual checks. A prominent **Prototype sample results** notice stays visible. Keyboard accessibility and heading-order examples are separated from confirmed WCAG findings. Sample timestamps and URLs are explicitly labeled as examples.

The original frontend foundation is retained in Git history. The final API wiring and report component are new integration work; they should not be attributed to the original frontend contributor.

## Verification

- `npm run lint`
- `npm run type-check`
- `npm run test:queue` — persistence, metadata round trips, migration, leases, concurrency, queue limits, URL policy, body limits and process deadlines.
- `npm run build`
- `npx playwright test` — the existing GitHub workflow now also runs the above checks when starting its test server. Browser transport stubs exercise deterministic frontend states; a separate real API/SQLite test persists findings from an actual axe scan of a local fixture. These tests do not claim to scan a public website through the deployed worker.
- Browser-tool visual checks and screenshots of the landing page, labeled sample report, expanded fix, filter and new-scan focus restoration.

The sandboxed Mac blocks `ps`, process-group supervision and Playwright Chromium launches. Its supervisor test is skipped locally and remains enabled on Linux CI. Docker is not installed locally. A containerized public-URL worker smoke test is still required on the target host before calling this production-deployed.

## Remaining work before public service operation

- Deploy the web and worker processes on a persistent Linux host sharing the same SQLite volume. Verify sandbox support, restart recovery, timeouts, blocked destinations and a live permitted webpage scan there. The older Vercel demos remain earlier sample/prototype deployments.
- Obtain a second human review of catalog guidance. Entries remain `pending_review`; the interface makes that status visible.
- Complete the screen-reader and disabled-user testing described in `manual-testing.md`.
- This release does not provide authentication, private reports, per-user abuse controls, scheduled deletion or distributed storage. Anyone with a report link can read and annotate it. Keep it as a limited student-project deployment until the team addresses public-service operations.

Official browser/container configuration reference: https://playwright.dev/docs/docker . The bundled profile comes from https://github.com/microsoft/playwright/blob/v1.64.1/utils/docker/seccomp_profile.json .
