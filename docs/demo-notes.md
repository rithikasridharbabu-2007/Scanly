# Demo notes

The integrated release includes URL validation, a real queue API, SQLite persistence, a separate sandboxed Playwright/axe worker, deterministic explanation reports, saved-report links, severity filters, expanded fixes, manual-review notes and keyboard-accessible controls.

The **View sample report** option uses `data/sample-report.json`. Its six confirmed examples and two separate manual checks are labeled **Prototype sample results**. It never appears automatically as a successful live scan.

Start the web process and worker together using the README commands. Linux Docker deployment requires user-namespace sandbox support and a persistent volume; a Vercel serverless deployment alone cannot run this architecture. This workspace has no Docker installation, and its macOS sandbox restricts browser subprocesses. Verify a genuine public-page scan on the target worker host before presentation.

Catalog guidance remains pending a second human review. Automated results do not certify WCAG/legal compliance. Authentication, private reports, distributed workers, automated report expiry and public-service abuse controls are outside this student-project release.

Presentation screenshots are in `docs/demo-screenshots/`. The result and expanded-fix images deliberately show labeled sample data.
