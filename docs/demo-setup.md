Final hosted preview: https://scanly-midsemester-demo-dkc70ydj5.vercel.app

Open it in Chrome using the Vercel owner account `rithikasridharbabu22-8116`. The previous public sample-only URL is unchanged.

# Run the integrated prototype

```bash
cd /Users/rithikasridharbabu/Documents/Codex/2026-11-02/i-need-an-urgent-working-prototype/outputs/scanly-integrated
npm ci --cache ../../work/npm-cache
npm run build
npm start -- --hostname 127.0.0.1 --port 3300
```

Open `http://127.0.0.1:3300`. No API key is required. Sample demo works without Chromium. For live local scanning, install Playwright Chromium and set `SCANLY_BROWSER_PATH` to its executable path if it is outside Playwright's default cache. This computer's execution sandbox may block launching browsers; use the verified hosted preview for the live demonstration.

Checks:

```bash
npm run lint
npm run type-check
npm run build
npm test -- --grep 'unit:'
PLAYWRIGHT_BROWSERS_PATH=../../work/browsers npm test -- --grep 'browser:'
```

The dedicated test configuration preserves the original team Playwright configuration and example tests. Screenshots are in `docs/demo-screenshots`. Integration and contribution notes are in `docs/integration-notes.md`. Final hosted scan evidence is in `docs/live-scan-verification.json`.
