# Vercel website and persistent scanner hosting

The Vercel deployment serves the current Next.js frontend, saved-report pages,
local rule catalog, and explicitly labeled sample report. Until the backend is
connected, the website displays **Live scanning is not connected on this
deployment** and scan/review requests return HTTP 503 (`SCANNER_NOT_CONNECTED`).
It does not create temporary SQLite reports or pretend a sample is a live scan.

## Connect live scanning

1. Run this repository's existing `compose.yaml` on a Linux Docker host with a
   persistent disk and Chromium user-namespace sandbox support. From the checkout:
   `docker compose up --build -d`. Both services share the `scan-data` volume;
   never place the web and worker on separate, unshared SQLite disks.
2. Terminate HTTPS at that host's reverse proxy and forward it to
   `127.0.0.1:3000`. Do not expose the worker as an HTTP service. Confirm a public
   test page reaches `completed` and that saved results/notes survive a restart.
   The basic `/api/health` endpoint alone does not prove the worker is running.
3. In the Vercel project, set the server environment variable
   `SCANLY_API_ORIGIN=https://your-scanner-host.example` for the desired deployment
   environment. Use an origin only, without credentials or a path, and never the
   Vercel website's own origin. Keep `VERCEL` out of the Docker backend environment.
4. Redeploy Vercel. Its rewrites forward `/api/scans` and nested manual-review
   routes to the persistent API, keeping browser requests on the website's origin.
5. Verify submission, a completed live report, copied `/scan/[id]` URLs in another
   browser, saved notes after restart, and print/PDF output on the actual host.

Existing scanner URL checks, limits, browser isolation, database migrations and
worker supervision remain in place. No LLM key is required. This split deployment
does not by itself add authentication or per-user quotas.

Vercel Functions do not provide a persistent local filesystem:
https://vercel.com/docs/functions/runtimes
The browser worker's container requirements are described at:
https://playwright.dev/docs/docker

A complete live product link can only be confirmed after that backend is online.
