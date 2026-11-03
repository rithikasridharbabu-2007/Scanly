# Demo notes

The integrated prototype combines PRs 10, 11, and 12 in an isolated local branch. See integration-notes.md for exact ownership and compatibility changes.

Live scanning has been verified on Vercel against W3C's deliberately inaccessible demonstration and Example Domain. Results vary by page, and inconclusive checks are separate from confirmed counts. The catalog's eight explanations are still pending team review. No live LLM is used.

Sample demo remains available with six clearly labeled local examples. It is also used after scanner failures; submitted URLs are never presented as successfully scanned when sample data is shown.

Limitations: one public IPv4 page, same-host resources only, standard ports, request/time limits, no authenticated sites or crawling, and no claim of accessibility/compliance certification. Some websites redirect across hosts or block automated browsers and will use the sample fallback. The preview requires its owner's Vercel account.

Checks: lint, type checking, build, and six unit/integration tests passed. Two automated browser tests cannot launch inside the local execution sandbox; the available browser tool verified desktop/mobile workflows and actual hosted scanning. Runtime dependency audit is clear; inherited lint tooling has 16 moderate development-only advisories.

Next steps: team review and approval of catalog entries; review and integrate this local branch; broaden safely supported rendering/redirects; add deployment/runtime controls before a public scanning service; run full browser/axe and assistive-technology testing outside the sandbox.
