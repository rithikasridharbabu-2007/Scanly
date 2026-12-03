"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type {
  ExplainedViolation,
  Impact,
  ScanReport,
} from "../../lib/accessibility/rule-catalog";
import sampleReport from "../../data/sample-report.json";

type Review = {
  reviewId: string;
  checkName: string;
  status: string;
  notes: string;
};

type ScanResponse = {
  scanId: string;
  requestedUrl: string;
  status: string;
  report?: ScanReport;
  manualReviews?: Review[];
  error?: { message: string };
};

const severities: Impact[] = ["critical", "serious", "moderate", "minor"];

const severityStyle: Record<string, string> = {
  critical: "bg-red-100 text-red-900",
  serious: "bg-orange-100 text-orange-900",
  moderate: "bg-amber-100 text-amber-900",
  minor: "bg-blue-100 text-blue-900",
};

async function jsonResponse(response: Response) {
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      body?.error?.message ??
        "Scanly could not reach the scan service. Please try again."
    );
  }

  if (!body || typeof body !== "object") {
    throw new Error("The scan service returned an invalid response.");
  }

  return body;
}

function pause(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      signal.removeEventListener("abort", abort);
      resolve();
    };

    const timer = setTimeout(finish, 800);

    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("Stopped", "AbortError"));
    };

    signal.addEventListener("abort", abort, { once: true });

    if (signal.aborted) abort();
  });
}

async function waitForScan(
  id: string,
  signal: AbortSignal,
  progress: (status: string) => void
) {
  const started = Date.now();

  while (!signal.aborted) {
    const scan = (await jsonResponse(
      await fetch(`/api/scans?scanId=${encodeURIComponent(id)}`, {
        signal,
        cache: "no-store",
      })
    )) as ScanResponse;

    if (scan.status === "failed") {
      throw new Error(scan.error?.message ?? "The scan could not be completed.");
    }

    if (scan.status === "completed") {
      if (!scan.report) {
        throw new Error("This scan has no report. Please start another scan.");
      }

      return scan;
    }


    if (scan.status !== "queued" && scan.status !== "running") {
      throw new Error("The scan service returned an unknown scan state.");
    }

    progress(
      scan.status === "queued"
        ? "Scanning: queued, waiting for the scanner…"
        : "Scanning: running accessibility checks with axe-core…"
    );

    if (Date.now() - started > 90_000) {
      throw new Error(
        "This scan is taking longer than expected. Keep this report link and reopen it later, or try another scan."
      );
    }


    await pause(signal);
  }

  throw new DOMException("Stopped", "AbortError");
}

export default function ScanlyAuditor({
  initialScanId,
  scannerUnavailable = false,
}: {
  initialScanId?: string;
  scannerUnavailable?: boolean;
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [invalidUrl, setInvalidUrl] = useState(false);
  const [status, setStatus] = useState(
    initialScanId ? "Scanning: loading your saved scan…" : ""
  );
  const [loading, setLoading] = useState(Boolean(initialScanId));
  const [report, setReport] = useState<ScanReport | null>(null);
  const [scanId, setScanId] = useState(initialScanId ?? "");
  const [sample, setSample] = useState(false);
  const [filter, setFilter] = useState("all");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [copyMessage, setCopyMessage] = useState("");

  const controller = useRef<AbortController | null>(null);
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialScanId) return;

    const request = new AbortController();
    controller.current = request;

    void waitForScan(initialScanId, request.signal, setStatus)
      .then((scan) => {
        if (!request.signal.aborted) {
          setUrl(scan.requestedUrl);
          setReport(scan.report!);
          setReviews(scan.manualReviews ?? []);
        }
      })
      .catch((cause) => {
        if (!request.signal.aborted) {
          setError(
            cause instanceof Error ? cause.message : "Could not load the scan."
          );
        }
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });

    return () => request.abort();
  }, [initialScanId]);

  useEffect(() => {
    if (report) reportHeading.current?.focus();
  }, [report]);

  useEffect(() => () => controller.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setInvalidUrl(false);
    setCopyMessage("");

    let parsed: URL;

    try {
      parsed = new URL(url.trim());

      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password
      ) {
        throw new Error();
      }
    } catch {
      setInvalidUrl(true);
      setError(
        "Please enter a valid website URL, including http:// or https://, without a username or password."
      );
      return;
    }

    controller.current?.abort();

    const request = new AbortController();
    controller.current = request;

    setLoading(true);
    setStatus("Scanning: validating the public webpage address…");
    setReport(null);
    setSample(false);
    setFilter("all");
    setReviews([]);
    setScanId("");

    try {
      const started = await jsonResponse(
        await fetch("/api/scans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: parsed.toString() }),
          signal: request.signal,
        })
      );

      if (typeof started.scanId !== "string") {
        throw new Error("The service did not return a scan ID.");
      }

      setScanId(started.scanId);

      window.history.replaceState(
        null,
        "",
        `/scan/${encodeURIComponent(started.scanId)}`
      );

      const completed = await waitForScan(
        started.scanId,
        request.signal,
        setStatus
      );

      if (!request.signal.aborted) {
        setReport(completed.report!);
        setReviews(completed.manualReviews ?? []);
      }
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(
          cause instanceof Error
            ? cause.message
            : "The scan could not be completed."
        );
      }
    } finally {
      if (controller.current === request && !request.signal.aborted) {
        setLoading(false);
      }
    }
  }

  function reset() {
    controller.current?.abort();

    setReport(null);
    setLoading(false);
    setError("");
    setInvalidUrl(false);
    setUrl("");
    setScanId("");
    setStatus("");
    setSample(false);
    setReviews([]);
    setFilter("all");
    setCopyMessage("");

    window.history.replaceState(null, "", "/");

    requestAnimationFrame(() => urlInput.current?.focus());
  }

  function showSample() {
    controller.current?.abort();

    setLoading(false);
    setError("");
    setFilter("all");
    setSample(true);
    setReport(sampleReport as ScanReport);
    setScanId("");
    setReviews([]);
    setCopyMessage("");

    window.history.replaceState(null, "", "/");
  }

  async function copyReportLink() {
    if (!scanId) return;

    const link = `${window.location.origin}/scan/${encodeURIComponent(scanId)}`;

    try {
      await navigator.clipboard.writeText(link);
      setCopyMessage("Report link copied.");
    } catch {
      setCopyMessage(
        "Could not copy automatically. Copy the report URL from your browser."
      );
    }
  }

  const findings =
    report?.violations.filter(
      (finding) =>
        filter === "all" ||
        (filter === "unrated" ? !finding.impact : finding.impact === filter)
    ) ?? [];

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      {scannerUnavailable && (
        <p className="border-b border-amber-300 bg-amber-50 px-5 py-4 text-center font-semibold text-amber-950 print:hidden">
          Live scanning is not connected on this deployment. You can explore a clearly labeled sample report.
        </p>
      )}
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Scanly</h1>
            <p className="text-sm text-slate-600">
              Clear guidance for a more accessible web
            </p>
          </div>

          <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-semibold text-teal-900">
            Accessibility auditor
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
        {!report && (
          <>
            <section
              className="mx-auto max-w-3xl text-center"
              aria-labelledby="intro-heading"
            >
              <p className="font-semibold text-blue-800">
                Understand the barriers. Know what to fix.
              </p>

              <h2
                id="intro-heading"
                className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl"
              >
                Check your website for accessibility issues
              </h2>

              <p className="mx-auto mt-5 max-w-2xl text-lg leading-8 text-slate-600">
                Scanly checks one public webpage with axe-core, then explains
                the findings, who they affect, and how to start fixing them.
              </p>
            </section>

            <div className="mx-auto mt-9 max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <form onSubmit={submit} noValidate>
                <label htmlFor="website-url" className="block font-semibold">
                  Website URL
                </label>

                <p
                  id="url-help"
                  className="mt-1 text-sm leading-6 text-slate-600"
                >
                  Include https:// or http://. Public pages only; private
                  networks and sign-in pages are unsupported.
                </p>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <input
                    ref={urlInput}
                    id="website-url"
                    type="url"
                    autoComplete="url"
                    maxLength={2048}
                    placeholder="https://example.com"
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    disabled={loading}
                    aria-invalid={invalidUrl}
                    aria-describedby={`url-help${error ? " url-error" : ""}`}
                    className="min-w-0 flex-1 rounded-lg border border-slate-400 bg-white px-4 py-3 focus:border-blue-700 focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 disabled:bg-slate-100"
                  />

                  <button
                    type="submit"
                    disabled={loading}
                    className="primary-button"
                  >
                    {loading ? "Scanning…" : "Scan website"}
                  </button>
                </div>

                {error && (
                  <p
                    id="url-error"
                    role="alert"
                    className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900"
                  >
                    {error}
                  </p>
                )}
              </form>

              {loading ? (
                <div className="mt-5 rounded-lg bg-blue-50 p-4 text-blue-900">
                  <p role="status" aria-live="polite" className="font-medium">
                    {status}
                  </p>

                  <p className="mt-2 text-sm">
                    A live scan can take up to 90 seconds once a worker starts.
                    Keep this tab open, or bookmark its link to return later.
                  </p>

                  <button
                    type="button"
                    className="text-button mt-3"
                    onClick={() => {
                      controller.current?.abort();
                      setLoading(false);
                      setError(
                        "Stopped waiting. A submitted scan can still finish in the background; keep its link to return later."
                      );
                    }}
                  >
                    Stop waiting
                  </button>
                </div>
              ) : (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    className="text-button"
                    onClick={showSample}
                  >
                    View sample report
                  </button>

                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    Explore a clearly labeled example without scanning a
                    website.
                  </p>
                </div>
              )}

              {scanId && !loading && error && (
                <p className="mt-3 text-sm text-slate-600">
                  Scan ID: <code className="break-all">{scanId}</code>. The
                  current address is its saved report link.
                </p>
              )}
            </div>
          </>
        )}

        {report && (
          <section aria-labelledby="results-heading" className="min-w-0">
            {sample && (
              <p
                role="status"
                className="mb-6 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 font-semibold text-amber-950"
              >
                Prototype sample results. These example findings did not come
                from a live scan of your URL.
              </p>
            )}

            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-teal-800">
                  {sample ? "Example report" : "Live scan results"}
                </p>

                <h2
                  id="results-heading"
                  ref={reportHeading}
                  tabIndex={-1}
                  className="mt-2 rounded text-3xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-blue-700 sm:text-4xl"
                >
                  Accessibility report
                </h2>

                <dl className="mt-4 space-y-2 text-sm text-slate-700">
                  <div>
                    <dt className="inline font-semibold">
                      {sample ? "Example URL: " : "Scanned URL: "}
                    </dt>
                    <dd className="inline break-all">{report.url}</dd>
                  </div>

                  <div>
                    <dt className="inline font-semibold">
                      {sample ? "Example timestamp: " : "Scan completed: "}
                    </dt>
                    <dd className="inline">
                      <time dateTime={report.timestamp}>
                        {new Date(report.timestamp).toLocaleString()}
                      </time>
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap gap-3 print:hidden">
                {!sample && scanId && (
                  <>
                    <button
                      type="button"
                      className="text-button"
                      onClick={copyReportLink}
                    >
                      Copy report link
                    </button>

                    <button
                      type="button"
                      className="text-button"
                      onClick={() => window.print()}
                    >
                      Print / Save as PDF
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={reset}
                  className="primary-button"
                >
                  Start another scan
                </button>

                {copyMessage && (
                  <p
                    role="status"
                    aria-live="polite"
                    className="w-full text-sm font-medium text-teal-800"
                  >
                    {copyMessage}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-5">
              <Count
                label="Total issue types"
                count={report.violations.length}
              />

              {severities.map((severity) => (
                <Count
                  key={severity}
                  label={severity}
                  count={report.summary[severity]}
                />
              ))}
            </div>

            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 leading-7 text-slate-700">
              <p>
                {report.violations.length === 0
                  ? "No violations were found by the enabled automated checks. This does not mean the page is fully accessible."
                  : `The automated checks flagged ${report.violations.length} issue types. Start with critical and serious findings, then review each suggested fix in the context of your page.`}{" "}
                {report.needsReview.length} findings need a manual check.
              </p>

              <p className="mt-2 text-sm">
                Counts group findings by axe-core rule, rather than counting
                every affected element. Catalog explanations marked as drafts
                still need a second human review.
              </p>

              {!report.explanationsAvailable && (
                <p className="mt-2 font-semibold">
                  Some explanations are unavailable. The original scanner
                  findings are still shown.
                </p>
              )}

              {!sample && (
                <p className="mt-2 text-sm">
                  Bookmark or copy this report link to reopen the saved report.
                </p>
              )}
            </div>

            <div className="print:hidden">
            <div className="mt-9 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h3 className="text-2xl font-bold">Automated findings</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {findings.length} of {report.violations.length} issue types
                  shown
                </p>
              </div>

              <div>
                <label
                  htmlFor="severity"
                  className="mr-3 text-sm font-semibold"
                >
                  Filter by severity
                </label>

                <select
                  id="severity"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  className="rounded-lg border border-slate-400 bg-white px-3 py-2 capitalize"
                >
                  <option value="all">All severities</option>

                  {severities.map((severity) => (
                    <option key={severity} value={severity}>
                      {severity}
                    </option>
                  ))}

                  <option value="unrated">Unrated</option>
                </select>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {findings.length ? (
                findings.map((finding) => (
                  <Finding key={finding.ruleId} finding={finding} />
                ))
              ) : (
                <p className="rounded-xl border border-slate-200 bg-white p-5">
                  {report.violations.length
                    ? "No findings match this filter."
                    : "Continue with the manual checks below."}
                </p>
              )}
            </div>

            <section
              className="mt-10"
              aria-labelledby="manual-heading"
            >
              <h3 id="manual-heading" className="text-2xl font-bold">
                Needs manual review
              </h3>

              <p className="mt-2 max-w-3xl leading-7 text-slate-600">
                These are unconfirmed findings, separate from the automated
                issue counts. Check keyboard operation, focus order,
                screen-reader output, and whether alternative text describes
                each image&apos;s purpose.
              </p>

              <div className="mt-5 space-y-4">
                {report.needsReview.map((finding) => (
                  <Finding key={finding.ruleId} finding={finding} />
                ))}
              </div>

              {!sample && (
                <div className="print:hidden">
                  <ManualReview
                    scanId={scanId}
                    reviews={reviews}
                    onSaved={(review) =>
                      setReviews((previous) => [...previous, review])
                    }
                  />
                </div>
              )}
            </section>
            </div>

            {/* Print a complete report without changing the screen filter or disclosure state. */}
            <section className="hidden print:block" aria-label="Complete printable findings">
              <h3 className="mt-9 text-2xl font-bold">Automated findings</h3>
              <div className="mt-5 space-y-4">
                {report.violations.map((finding) => (
                  <Finding key={finding.ruleId} finding={finding} expanded />
                ))}
                {!report.violations.length && <p>No confirmed automated findings.</p>}
              </div>
              <h3 className="mt-9 text-2xl font-bold">Needs manual review</h3>
              <p>These findings are unconfirmed and separate from the automated issue counts.</p>
              <div className="mt-5 space-y-4">
                {report.needsReview.map((finding) => (
                  <Finding key={finding.ruleId} finding={finding} expanded />
                ))}
              </div>
              {!sample && reviews.length > 0 && (
                <section className="mt-9" aria-label="Saved manual reviews">
                  <h3 className="text-2xl font-bold">Saved manual reviews</h3>
                  {reviews.map((review) => (
                    <div key={review.reviewId} className="mt-4 text-sm leading-6">
                      <strong>{review.checkName}</strong> — {review.status.replaceAll("_", " ")}
                      <p className="whitespace-pre-wrap break-words">{review.notes}</p>
                    </div>
                  ))}
                </section>
              )}
            </section>
          </section>
        )}

        <footer className="mx-auto mt-12 max-w-3xl border-t border-slate-200 pt-6 text-center text-sm leading-6 text-slate-600">
          Scanly provides automated accessibility guidance. It does not replace
          a manual audit, testing with disabled users, or certify WCAG or legal
          compliance. Explanations are stored locally; no live LLM or API key
          is required.
        </footer>
      </div>
    </main>
  );
}

function Count({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-3xl font-bold text-blue-950">{count}</p>
      <p className="mt-1 text-sm font-semibold capitalize text-slate-700">
        {label}
      </p>
    </div>
  );
}

function Finding({ finding, expanded }: { finding: ExplainedViolation; expanded?: boolean }) {
  const explanation = finding.explanation;
  const Container = expanded ? "div" : "details";
  const Heading = expanded ? "h4" : "summary";

  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <Container>
        <Heading className="cursor-pointer p-5 marker:text-blue-800 sm:p-6">
          <span className="ml-1 font-semibold">
            {explanation.plainTitle}
          </span>

          <span
            className={`ml-3 inline-block rounded-full px-3 py-1 text-xs font-bold capitalize ${
              finding.resultType === "needs_review"
                ? "bg-slate-100 text-slate-800"
                : severityStyle[finding.impact ?? ""] ??
                  "bg-slate-100 text-slate-800"
            }`}
          >
            {finding.resultType === "needs_review"
              ? "Manual check"
              : finding.impact ?? "Unrated"}
          </span>

          <span className="mt-2 block break-words text-sm text-slate-600">
            {finding.ruleId.startsWith("manual:")
              ? "Manual check"
              : "axe-core rule"}
            : <code>{finding.ruleId}</code>
            <span className="ml-3 text-blue-800">
              Expand explanation and fix
            </span>
          </span>
        </Heading>

        <div className="space-y-5 border-t border-slate-100 px-5 py-6 text-sm leading-7 sm:px-6">
          <p className="inline-block rounded bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {explanation.reviewStatus === "approved"
              ? "Reviewed guidance"
              : explanation.reviewStatus === "fallback"
                ? "Engine guidance / manual guidance"
                : "Draft guidance — human review pending"}
          </p>

          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h4 className="font-bold">What this means</h4>
              <p>{explanation.plainLanguageSummary}</p>
            </div>

            <div>
              <h4 className="font-bold">Why it matters</h4>
              <p>{explanation.whyItMatters}</p>

              {explanation.whoIsAffected.length > 0 && (
                <p className="mt-2">
                  Who is affected:{" "}
                  {explanation.whoIsAffected.join(", ")}.
                </p>
              )}
            </div>
          </div>

          <div>
            <h4 className="font-bold">Technical description</h4>
            <p>{finding.description}</p>
          </div>

          <div className="rounded-lg border border-teal-200 bg-teal-50 p-4">
            <h4 className="font-bold text-teal-950">Suggested fix</h4>
            <p className="text-teal-950">
              {explanation.suggestedFix}
            </p>

            {explanation.manualCheck && (
              <p className="mt-2 text-teal-950">
                Manual verification: {explanation.manualCheck}
              </p>
            )}
          </div>

          {explanation.exampleFix && (
            <div>
              <h4 className="font-bold">
                Corrected HTML or CSS example
              </h4>

              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-slate-950 p-4 text-xs leading-6 text-slate-100">
                <code>{explanation.exampleFix.after}</code>
              </pre>
            </div>
          )}

          <div>
            <h4 className="font-bold">
              Affected elements ({finding.affectedElements.length})
            </h4>

            {finding.affectedElements.length ? (
              <ul className="mt-2 space-y-3">
                {finding.affectedElements
                  .slice(0, 10)
                  .map((element, index) => (
                    <li
                      key={index}
                      className="min-w-0 rounded-lg bg-slate-100 p-3"
                    >
                      <p className="break-all font-mono text-xs">
                        Selector:{" "}
                        {element.target.join(" → ") ||
                          "Not supplied by this scan"}
                      </p>

                      <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all text-xs leading-6">
                        <code>{element.html}</code>
                      </pre>

                      {element.failureSummary && (
                        <p className="mt-2 whitespace-pre-wrap">
                          {element.failureSummary}
                        </p>
                      )}
                    </li>
                  ))}
              </ul>
            ) : (
              <p>No element details were supplied.</p>
            )}

            {finding.affectedElements.length > 10 && (
              <p>Showing the first 10 elements.</p>
            )}
          </div>

          <p>
            <strong>WCAG reference: </strong>
            {explanation.wcagCriteria.length
              ? explanation.wcagCriteria
                  .map(
                    (criterion) =>
                      `${criterion.id} ${criterion.name} (Level ${criterion.level})`
                  )
                  .join("; ")
              : explanation.isBestPractice
                ? "Accessibility best practice; not a standalone WCAG failure."
                : "See the engine's guidance and check applicability manually."}
          </p>

          <p>
            <a
              className="text-button"
              href={explanation.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Read the rule guidance
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        </div>
      </Container>
    </article>
  );
}

function ManualReview({
  scanId,
  reviews,
  onSaved,
}: {
  scanId: string;
  reviews: Review[];
  onSaved: (review: Review) => void;
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const data = new FormData(form);

    setSaving(true);
    setError("");
    setMessage("");

    const request = new AbortController();
    pending.current = request;

    try {
      const review = await jsonResponse(
        await fetch(
          `/api/scans/${encodeURIComponent(scanId)}/manual-reviews`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              checkName: data.get("checkName"),
              status: data.get("status"),
              notes: data.get("notes"),
            }),
            signal: request.signal,
          }
        )
      );

      if (request.signal.aborted) return;

      onSaved(review);
      form.reset();
      setMessage("Manual review saved with this report.");
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not save the review."
        );
      }
    } finally {
      if (!request.signal.aborted) setSaving(false);
    }
  }

  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h4 className="font-bold">Record a manual check</h4>

      <form
        onSubmit={save}
        className="mt-4 grid gap-4 sm:grid-cols-2"
      >
        <div>
          <label
            htmlFor="check-name"
            className="block text-sm font-semibold"
          >
            Check
          </label>

          <select
            id="check-name"
            name="checkName"
            className="mt-2 w-full rounded-lg border border-slate-400 bg-white p-3"
          >
            <option>Keyboard navigation</option>
            <option>Screen-reader experience</option>
            <option>Alternative text quality</option>
            <option>Focus order and visibility</option>
            <option>Color contrast verification</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="check-status"
            className="block text-sm font-semibold"
          >
            Outcome
          </label>

          <select
            id="check-status"
            name="status"
            className="mt-2 w-full rounded-lg border border-slate-400 bg-white p-3"
          >
            <option value="needs_review">Needs review</option>
            <option value="passed">Passed manual check</option>
            <option value="failed">Failed manual check</option>
            <option value="not_applicable">Not applicable</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="check-notes"
            className="block text-sm font-semibold"
          >
            Notes
          </label>

          <textarea
            id="check-notes"
            name="notes"
            maxLength={10000}
            rows={3}
            className="mt-2 w-full rounded-lg border border-slate-400 p-3"
          />
        </div>

        <div>
          <button
            type="submit"
            disabled={saving}
            className="primary-button"
          >
            {saving ? "Saving…" : "Save manual review"}
          </button>
        </div>

        {message && (
          <p role="status" className="text-sm text-teal-900">
            {message}
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-900">
            {error}
          </p>
        )}
      </form>

      {reviews.length > 0 && (
        <ul
          aria-label="Saved manual reviews"
          className="mt-5 space-y-3"
        >
          {reviews.map((review) => (
            <li
              key={review.reviewId}
              className="rounded-lg bg-slate-100 p-4 text-sm leading-6"
            >
              <strong>{review.checkName}</strong> —{" "}
              {review.status.replaceAll("_", " ")}
              <p className="whitespace-pre-wrap break-words">
                {review.notes}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}