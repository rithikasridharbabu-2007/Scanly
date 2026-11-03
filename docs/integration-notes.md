# Scanly team integration — mid-semester demo

This is an isolated local integration branch, `prototype/team-demo-integration`, in `outputs/scanly-integrated`. The earlier prototype remains in `outputs/scanly`, with a pre-integration source backup in `work/scanly-prototype-before-team-integration.tar.gz`.

## Contributions integrated

- [PR #10 — Isaac: scanner and API](https://github.com/rithikasridharbabu-2007/Scanly/pull/10), commit `afea862`. The axe runner and original scanner/types implementation are unchanged. The original API routes were moved from `app/api` to `src/app/api` to coexist with the frontend. Only the scans route's relative import path and an unused health-route import were adjusted.
- [PR #11 — Sathini: explanation catalog](https://github.com/rithikasridharbabu-2007/Scanly/pull/11), commit `b5a157a`. Both catalog files are unchanged. The report uses `explainScannerResult` and preserves pending-review status, original scanner evidence, unknown-rule fallback, and the distinction between violations and incomplete checks.
- [PR #12 — Anushree: accessible URL form](https://github.com/rithikasridharbabu-2007/Scanly/pull/12), commit `053e78b`. The original page was extracted to `src/components/scan-form.tsx`; its content, form, responsive layout, and controls are retained. Added a scan callback, live/sample modes, and focus restoration. The page entry now renders the integrated controller.

These PRs were open when inspected. No PR was merged on GitHub, no remote branch was overwritten, and nothing was pushed. Local merge commits retain the contributions' Git ancestry. Dependency/configuration conflicts were resolved only on this integration branch.

## Integration changes

The canonical app directory is `src/app`. The backend's original Next configuration is retained in `docs/pr-baselines/backend-next.config.mjs`; the active frontend Next configuration combines Tailwind setup with server external packages and explicit browser-file tracing. Experimental caching options were omitted because the demo does not need them. Dependencies and their lockfile were reconciled into one install.

The report UI adds severity filters, expandable explanations and fixes, explicit sample notices, scan metadata, and another-scan behavior. Six local examples remain available as a dependable fallback. Catalog guidance is visibly marked **Pending team review**. No LLM or API key is used.

The new `POST /api/audit` hosting adapter reuses Isaac's `runAxeScan` with a serverless Chromium package. It awaits completion in one request, avoiding cross-instance/background-job dependence on the original in-memory Map. The original `/api/scans` remains locally available and is guarded on Vercel; the hosted integration uses `/api/audit`.

Live results preserve axe rule IDs, impact, descriptions, snippets, tags, and selectors. Incomplete checks are shown separately as manual review and are excluded from confirmed issue counts. The catalog's eight rules remain drafts pending human review.

## Scope and limits

- One public IPv4 HTTP(S) page on standard ports per scan; local/private destinations and credentials are rejected.
- The destination is resolved and pinned for the browser. Requests are restricted to that hostname and GET/HEAD, with a 100-request cap. Cross-host redirects, third-party resources, service workers, and WebSockets are restricted. Use the final URL including `www` where appropriate.
- These restrictions can change rendered content and therefore findings. The report discloses scan scope and skipped resources. This is a constrained prototype, not a complete audit or a production-hardened public crawler.
- Dynamic interactions, authenticated pages, screen-reader usability, meaningful alternative text, and full WCAG conformance need manual review.
- Browser startup/navigation/checks are bounded. Unavailable scans produce clearly labeled sample results; they never become fabricated live observations.
- The local execution sandbox still blocks spawned browser processes. The available browser tool can test the UI; the Vercel-hosted Chromium runtime must be tested separately.
- `npm audit --omit=dev` reports zero vulnerabilities. The inherited ESLint development-tool dependency tree reports 16 moderate advisories. No forced major upgrades or unrelated changes were applied.

## Validation

Lint, TypeScript checks, and the production build passed. Six focused unit/integration tests passed, covering catalog integrity, observed evidence, manual-review separation, unknown-rule fallback, sample provenance, URL restrictions, and invalid API inputs. The two automated browser tests are included but blocked before app assertions by macOS Mach-port sandbox permissions. The actual UI was exercised with the available browser tool, including validation, sample loading, six findings, critical/empty filters, keyboard expansion, review status, focus restoration, and 390-pixel mobile views.

The first Vercel preview built successfully. Its first audit request exposed a missing `playwright-core/browsers.json` file in the serverless bundle. Explicit Playwright file tracing was added and a corrected preview was submitted. Consult `docs/live-scan-verification.json` for the final hosted test evidence.

## Verified hosted behavior

The corrected preview passed real scans: W3C's deliberately inaccessible demo returned five confirmed rule violations (two critical, three serious) plus one inconclusive manual-review check. `https://example.com/` returned zero confirmed violations plus one manual-review check. A loopback destination was rejected with HTTP 400. These are actual axe-core outputs, not the local fixture.

The hosted Chrome interface also completed the live W3C scan and displayed its real selectors, counts, and draft catalog guidance. This preview requires the Vercel owner account; the in-app browser may be signed into a different account. The previous public sample-only deployment is unchanged.

## Final preview

https://scanly-midsemester-demo-dkc70ydj5.vercel.app

Vercel reports Ready after the cloud install, TypeScript check, and Next build. Affected HTML snippets are initially limited to three examples, with the rest available through a native expandable control. This keeps the suggested fix visible without discarding evidence. The scan engine and runtime packaging match the verified corrected preview.

The final preview was also exercised through its actual hosted Chrome UI: URL submission, live loading, five real confirmed rules, one manual-review check, draft catalog guidance, real image selectors and snippets, and keyboard expansion/collapse of the remaining thirty image elements all worked.
