import sample from '../../data/sample-scan.json';
import { explainScannerResult, getCatalogEntry, type ScannerResult, type ExplainedViolation } from '../accessibility/rule-catalog';

export const severities = ['critical', 'serious', 'moderate', 'minor'] as const;
export type Severity = typeof severities[number];
export interface Finding {
  id: string; title: string; severity: Severity | 'unrated'; selector: string; html: string;
  technical: string; explanation: string; why: string; fix: string; wcag: string;
  wcagUrl?: string; example: string; kind: string; affectedNodes?: number; snippets?: string[]; reviewStatus?: string; manualCheck?: string | null;
}
export interface Report {
  url: string; scannedAt: string; source: 'sample' | 'live'; findings: Finding[]; needsReview: Finding[]; reason?: string; scopeNote?: string;
}

export function validateUrl(value: string): string {
  if (!value.trim()) throw new Error('Enter a website URL to continue.');
  if (/\s/.test(value.trim()) || !/^https?:\/\//i.test(value.trim())) {
    throw new Error('Enter a full website URL beginning with https:// or http://.');
  }
  try {
    const url = new URL(value.trim());
    if (!url.hostname || url.username || url.password) throw new Error();
    return url.href;
  } catch { throw new Error('Enter a valid website URL, for example https://example.com.'); }
}

export function sampleReport(url: string, reason?: string): Report {
  return { url, scannedAt: new Date().toISOString(), source: 'sample', reason, needsReview: [],
    findings: sample.findings.map(f => {
      const entry = getCatalogEntry(f.id);
      return { ...f, severity: f.severity as Severity,
        title: entry?.plainTitle ?? f.title,
        explanation: entry?.plainLanguageSummary ?? f.explanation,
        why: entry?.whyItMatters ?? f.why, fix: entry?.suggestedFix ?? f.fix,
        example: entry?.exampleFix?.after ?? f.example,
        reviewStatus: entry?.reviewStatus ?? 'prototype_example', manualCheck: entry?.manualCheck,
      };
    }) };
}

export function normalizeLive(result: ScannerResult & { scopeNote?: string; violations: (ScannerResult['violations'][number] & { targets?: string[][] })[] }): Report {
  if (!result || typeof result.url !== 'string' || !Array.isArray(result.violations) ||
      !Number.isFinite(Date.parse(result.timestamp))) throw new Error('Incomplete scanner response');
  for (const v of [...result.violations, ...(result.incomplete ?? [])]) {
    if (typeof v.id !== 'string' || !Array.isArray(v.htmlSnippets)) throw new Error('Invalid finding');
  }
  const explained = explainScannerResult(result);
  const mapFinding = (v: ExplainedViolation, index: number, reviewOnly = false): Finding => {
    const raw = reviewOnly ? result.incomplete?.[index] : result.violations[index];
    const target = !reviewOnly ? result.violations[index]?.targets?.[0]?.join(' ') : '';
    const guidance = v.explanation;
    return {
      id: v.ruleId, title: `${reviewOnly ? 'Check: ' : ''}${guidance.plainTitle}`,
      severity: severities.includes(v.impact as Severity) ? v.impact as Severity : 'unrated',
      selector: target || 'Selector not supplied; review the affected HTML below.',
      html: v.affectedElements[0]?.html ?? 'No HTML snippet supplied.',
      snippets: v.affectedElements.map(e => e.html), affectedNodes: raw?.affectedNodes,
      technical: v.description, explanation: guidance.plainLanguageSummary,
      why: guidance.whyItMatters, fix: guidance.suggestedFix,
      wcag: guidance.isBestPractice ? 'Deque best practice; this finding alone does not establish a WCAG failure.' :
        guidance.wcagCriteria.map(c => `${c.id} ${c.name} · Level ${c.level}`).join('; ') || 'No local WCAG mapping; consult the original rule guidance.',
      wcagUrl: guidance.sourceUrl.startsWith('https://dequeuniversity.com/') ? guidance.sourceUrl : undefined,
      example: guidance.exampleFix?.after ?? '', kind: reviewOnly ? 'axe-core incomplete · manual review' : 'axe-core',
      reviewStatus: guidance.reviewStatus, manualCheck: guidance.manualCheck,
    };
  };
  return { url: result.url, scannedAt: result.timestamp, source: 'live',
    findings: explained.violations.map((v, i) => mapFinding(v, i)),
    needsReview: explained.needsReview.map((v, i) => mapFinding(v, i, true)),
    scopeNote: result.scopeNote,
  };
}

export function counts(findings: Finding[]) {
  return Object.fromEntries([...severities, 'unrated'].map(s => [s, findings.filter(f => f.severity === s).length])) as Record<Severity | 'unrated', number>;
}

export async function runLiveScan(url: string): Promise<Report> {
  const response = await fetch('/api/audit', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }), signal: AbortSignal.timeout(65000), cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'The scanner could not complete.');
  if (data.source !== 'live') throw new Error('The scanner did not return verified live results.');
  return normalizeLive(data.result);
}
