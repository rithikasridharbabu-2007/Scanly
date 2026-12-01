# 60–90 second demo

1. “Scanly checks a public webpage for accessibility barriers and explains how developers can start fixing them. It uses axe-core for detection and a local explanation catalog.”
2. Submit an empty URL to show validation. Enter a permitted public URL and submit. “The request is validated and stored in the queue. A separate browser worker runs the scan.”
3. On a configured worker host, show the saved report. Point out the scanned URL, timestamp, issue-type counts and severity filter. Open one issue to show the original rule, selector, technical text, plain-language explanation, WCAG reference and corrected example.
4. “Unconfirmed findings are kept under Needs manual review. We can record a keyboard or screen-reader check and reopen the same report link later.”
5. “Automated checks cannot certify that a website is accessible. Our draft explanations still need a second human review.”
6. Select **Start another scan**.

If the worker host is unavailable, use **View sample report** and say: “These are Prototype sample results, loaded from local JSON to demonstrate the interface. This is not a live scan.” Do not describe the sample dashboard as live.
