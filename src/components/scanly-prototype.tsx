'use client';

import { useEffect, useRef, useState } from 'react';
import ScanForm from './scan-form';
import Link from 'next/link';
import { counts, runLiveScan, sampleReport, severities, type Finding, type Report, type Severity } from '../../lib/demo/report';

function Mark({ small = false }: { small?: boolean }) {
  return <span className={`brand-mark ${small ? 'small' : ''}`} aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M11 5H6v6M21 5h5v6M26 21v6h-5M11 27H6v-6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/><path d="m11 16 4 4 7-8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span>;
}

function Issue({ finding, index }: { finding: Finding; index: number }) {
  return <article className="issue-card">
    <details>
      <summary><span className="issue-number">{String(index + 1).padStart(2, '0')}</span><span className="issue-title"><span className="issue-heading">{finding.title}</span><span className="rule"><code>{finding.id}</code><span> · {finding.kind}</span></span></span><span className={`badge ${finding.severity}`}>{finding.severity}</span><span className="chevron" aria-hidden="true">⌄</span></summary>
      <div className="issue-body">
        {finding.reviewStatus && <p className="catalog-status"><strong>Explanation status:</strong> {finding.reviewStatus === 'pending_review' ? 'Pending team review' : finding.reviewStatus === 'fallback' ? 'Original scanner guidance; no catalog entry' : 'Prototype example'}</p>}
        {finding.manualCheck && <p className="manual-check"><strong>Manual check:</strong> {finding.manualCheck}</p>}
        <div className="issue-columns"><section><h3>What this means</h3><p>{finding.explanation}</p><h3>Why it matters</h3><p>{finding.why}</p></section><section className="fix-panel"><span className="eyebrow">A practical next step</span><h3>Suggested fix</h3><p>{finding.fix}</p></section></div>
        <div className="technical"><h3>Affected element</h3><code className="selector">{finding.selector}</code>{finding.affectedNodes !== undefined && <p>{finding.affectedNodes} affected element{finding.affectedNodes === 1 ? '' : 's'}</p>}{(finding.snippets?.length ? finding.snippets : [finding.html]).slice(0, 3).map((html, i) => <pre key={i}><code>{html}</code></pre>)}{finding.snippets && finding.snippets.length > 3 && <details className="more-elements"><summary>View {finding.snippets.length - 3} more affected elements</summary>{finding.snippets.slice(3).map((html, i) => <pre key={i}><code>{html}</code></pre>)}</details>}<h3>Technical description</h3><p>{finding.technical}</p></div>
        {finding.example && <div className="code-example"><div><span>Example corrected HTML</span><span>Adapt to your page</span></div><pre><code>{finding.example}</code></pre></div>}
        <p className="reference"><strong>WCAG reference</strong><br/>{finding.wcag} {finding.wcagUrl && <a href={finding.wcagUrl} target="_blank" rel="noreferrer">Read guidance ↗<span className="sr-only"> (opens a new tab)</span></a>}</p>
      </div>
    </details>
  </article>;
}

export default function ScanlyPrototype() {
  const [phase, setPhase] = useState<'landing' | 'loading' | 'results'>('landing');
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState<'sample' | 'live'>('live');
  const [report, setReport] = useState<Report | null>(null);
  const [filter, setFilter] = useState<Severity | 'all' | 'unrated'>('all');
  const heading = useRef<HTMLHeadingElement>(null);
  
  const busy = useRef(false);
  useEffect(() => { if (phase !== 'landing') { heading.current?.focus(); window.scrollTo(0, 0); } }, [phase]);

  async function startScan(value: string, selectedMode: 'live' | 'sample') {
    if (busy.current) return;
    const normalized = value;
    busy.current = true; setUrl(normalized); setMode(selectedMode); setPhase('loading'); setFilter('all');
    const minimumDelay = new Promise(resolve => setTimeout(resolve, 1400));
    let next: Report;
    if (selectedMode === 'live') {
      try { next = await runLiveScan(normalized); }
      catch (error) { next = sampleReport(normalized, `Live scan unavailable: ${(error as Error).message} These local examples are not findings from your website.`); }
    } else next = sampleReport(normalized);
    await minimumDelay; setReport(next); setPhase('results'); busy.current = false;
  }

  function reset() { setPhase('landing'); setFilter('all'); requestAnimationFrame(() => { window.scrollTo(0, 0); }); }
  const totals = report ? counts(report.findings) : null;
  const visible = report?.findings.filter(f => filter === 'all' || f.severity === filter) ?? [];

  return <>
    <a className="skip-link" href="#main">Skip to main content</a>
    {phase !== 'landing' && <header className="site-header"><div className="header-inner"><Link href="/" className="brand" aria-label="Scanly home"><Mark small/>scanly<span className="brand-dot">.</span></Link><nav aria-label="Main navigation"><a href="#how-it-works">How it works</a><span className="prototype-label"><span aria-hidden="true">◈</span> Mid-semester prototype</span></nav></div></header>}
    <main id="main">
      {phase === 'landing' && <ScanForm focusOnMount={report !== null} onScan={startScan} />}
      {phase === 'loading' && <section className="loading-section container"><span className="eyebrow">One step closer to a more inclusive web</span><div className="loading-symbol"><Mark/></div><h1 ref={heading} tabIndex={-1}>{mode === 'sample' ? 'Preparing your example report.' : 'Checking for accessibility barriers.'}</h1><div role="status" aria-live="polite"><p>{mode === 'sample' ? 'Loading local accessibility examples and their suggested fixes.' : 'Accessibility checks are running with Playwright and axe-core.'}</p><p className="loading-url">{url}</p></div><ol className="loading-steps"><li><span aria-hidden="true">✓</span> Website address validated</li><li><span aria-hidden="true">02</span> {mode === 'sample' ? 'Preparing sample accessibility findings' : 'Running automated accessibility checks'}</li><li><span aria-hidden="true">03</span> Organizing explanations and fixes</li></ol><div className="notice">{mode === 'sample' ? <><strong>Prototype sample results</strong><p>This demo uses local examples. We are not scanning your website.</p></> : <><strong>Live scanner mode</strong><p>If the scanner is unavailable, the report will clearly identify sample findings.</p></>}</div></section>}
      {phase === 'results' && report && totals && <div className="container report">
        <div className="report-topline"><span className="eyebrow">Your accessibility report</span><button className="secondary" onClick={reset}><span aria-hidden="true">↻</span> Start another scan</button></div><h1 ref={heading} tabIndex={-1}>A clearer path to <span>better access.</span></h1><p className="report-intro">Understand the barriers. Make meaningful improvements, one fix at a time.</p>
        <div className={`notice ${report.source === 'live' ? 'live-notice' : ''}`} role="status"><span className="notice-icon" aria-hidden="true">{report.source === 'sample' ? 'i' : '✓'}</span><div><strong>{report.source === 'sample' ? 'Prototype sample results' : 'Live scan results · Playwright + axe-core'}</strong><p>{report.source === 'sample' ? report.reason ?? 'These six local examples illustrate a report. They are not findings from the submitted website.' : 'Automated findings from the submitted page. Explanations are provided by a local rule catalog.'}</p></div></div>
        <dl className="scan-meta"><div><dt>{report.source === 'sample' ? 'Submitted URL · not scanned' : 'Scanned URL'}</dt><dd>{report.url}</dd></div><div><dt>{report.source === 'sample' ? 'Report generated' : 'Scan date & time'}</dt><dd><time dateTime={report.scannedAt}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(report.scannedAt))}</time></dd></div><div><dt>Report source</dt><dd>{report.source === 'sample' ? 'Local sample dataset' : 'Live automated check'}</dd></div></dl>
        {report.scopeNote && <p className="scan-scope"><strong>Scan scope:</strong> {report.scopeNote}</p>}
        <section aria-label="Issue summary" className="metrics"><div className="metric total"><span>Total issues</span><strong>{report.findings.length}</strong><small>{report.source === 'sample' ? 'Illustrative findings' : 'Rule-level findings'}</small></div>{severities.map(s => <div className={`metric ${s}`} key={s}><span><span className="severity-dot" aria-hidden="true"/>{s}</span><strong>{totals[s]}</strong><small>{s === 'critical' ? 'Address first' : s === 'serious' ? 'High priority' : s === 'moderate' ? 'Plan to improve' : 'Small improvements'}</small></div>)}</section>
        {totals.unrated > 0 && <p>{totals.unrated} additional finding(s) have no axe-core impact rating; shown as “unrated.”</p>}
        <section className="overall"><span className="overall-icon" aria-hidden="true">↗</span><div><h2>{report.findings.length ? 'Start with the barriers that block participation.' : 'No automated violations reported.'}</h2><p>{report.findings.length ? `${report.source === 'sample' ? 'In this example, ' : ''}${totals.critical} critical and ${totals.serious} serious findings deserve attention first. Review each finding in context before applying a fix.` : 'This is a useful starting point. Manual keyboard and screen reader checks are still needed.'}</p></div></section>
        <section className="findings-section" aria-labelledby="findings-title"><div className="findings-heading"><div><h2 id="findings-title">Accessibility findings <span className="count-chip">{report.findings.length}</span></h2><p>Open a finding to understand it and explore a fix.</p></div><span className="tiny-label">ORDERED BY SEVERITY</span></div><div role="group" aria-label="Filter by severity" className="filters">{(['all', ...severities, ...(totals.unrated ? ['unrated'] : [])] as Array<'all' | Severity | 'unrated'>).map(s => <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s as typeof filter)}>{s === 'all' ? 'All findings' : s}<span>{s === 'all' ? report.findings.length : totals[s]}</span></button>)}</div><p className="result-count" role="status" aria-live="polite">Showing {visible.length} of {report.findings.length} findings{filter !== 'all' ? ` · ${filter}` : ''}</p><div className="issues">{[...visible].sort((a,b) => [...severities, 'unrated'].indexOf(a.severity) - [...severities, 'unrated'].indexOf(b.severity)).map((f,i) => <Issue key={f.id} finding={f} index={i}/>)}{visible.length === 0 && <div className="empty-state"><h3>No {filter === 'all' ? '' : filter} findings in this report.</h3><p>Try another severity filter to explore the other findings.</p></div>}</div></section>
        {report.needsReview.length > 0 && <section className="findings-section manual-review-section" aria-labelledby="manual-review-title"><h2 id="manual-review-title">Needs manual review ({report.needsReview.length})</h2><p>These checks are inconclusive and are not included in the confirmed issue counts.</p><div className="issues">{report.needsReview.map((finding, index) => <Issue key={finding.id} finding={finding} index={index}/>)}</div></section>}
        <aside id="how-it-works" className="manual-note"><span className="eyebrow">Keep people in the process</span><h2>A scan is a starting point.</h2><p>Automated checks cannot establish accessibility or WCAG compliance. Test with a keyboard, review focus order, and involve screen reader users. The sample keyboard finding illustrates manual review; it is not a built-in axe-core rule.</p></aside>
      </div>}
    </main>
    <footer><div className="container footer-inner"><span className="brand footer-brand"><Mark small/>scanly<span className="brand-dot">.</span></span><p>Built for a web that includes more people.</p><span>Educational prototype · Scanly team</span></div></footer>
  </>;
}
