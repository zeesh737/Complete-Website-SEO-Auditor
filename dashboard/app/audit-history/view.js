"use client";
import SiteNavigation from "../SiteNavigation";
import AuditApp from "../AuditApp";
import ReportTitle from "../ReportTitle";

import { useEffect, useMemo, useRef, useState } from "react";

const dateValue = (value) => value ? new Date(value).toLocaleString() : "—";
const scoreValue = (value) => value == null ? "—" : `${value}/100`;
const pretty = (value) => String(value ?? "—").replaceAll("_", " ");
const jsonValue = (value) => JSON.stringify(value, (key, item) => key === "__v" ? undefined : item, 2);

function SavedRecord({ record }) {
  if (!record) return null;
  const visible = Object.fromEntries(Object.entries(record).filter(([key, value]) => value !== undefined && value !== null && key !== "__v"));
  return <details className="ownerReportChecks"><summary>Audit record and run metadata</summary><pre>{jsonValue(visible)}</pre></details>;
}

function CrawledPage({ page }) {
  return <article className="ownerCrawledPage"><div className="ownerCrawledPageHeader"><div><a href={page.url} target="_blank" rel="noreferrer">{page.url || "Crawled page"}</a><p>{page.title || "No page title recorded"}</p></div><span className="countBadge">HTTP {page.statusCode ?? page.fetchStatus ?? "—"}</span></div><div className="ownerCrawledPageFacts"><span>{page.wordCount ?? 0} words</span><span>{page.images?.length ?? 0} images</span><span>{page.internalLinks?.length ?? 0} internal links</span><span>{page.structuredData?.length ?? 0} schema blocks</span></div>{page.errors?.length > 0 && <p className="error">{page.errors.join(" · ")}</p>}<details className="ownerReportChecks"><summary>View all extracted crawl data</summary><pre>{jsonValue(page)}</pre></details></article>;
}

function LighthouseResults({ pagespeed }) {
  const [device, setDevice] = useState("mobile");
  const result = pagespeed?.[device];
  const labels = { performance: "Performance", accessibility: "Accessibility", "best-practices": "Best Practices", seo: "SEO" };
  const metricLabels = { "first-contentful-paint": "First Contentful Paint", "largest-contentful-paint": "Largest Contentful Paint", "speed-index": "Speed Index", "total-blocking-time": "Total Blocking Time", "cumulative-layout-shift": "Cumulative Layout Shift", "interaction-to-next-paint": "Interaction to Next Paint", "server-response-time": "Server Response Time" };
  if (!pagespeed) return <section className="ownerLighthouse"><h3 className="ownerDetailSubhead">Lighthouse results</h3><p className="emptyState">No Lighthouse results were saved for this audit.</p></section>;
  return <section className="ownerLighthouse"><div className="ownerLighthouseTitle"><div><h3 className="ownerDetailSubhead">Lighthouse results</h3><p className="muted">Google PageSpeed Insights lab scores, metrics, opportunities and diagnostics.</p></div><div className="deviceSwitch" role="tablist" aria-label="Lighthouse device profile"><button type="button" className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")} aria-pressed={device === "mobile"}>Mobile</button><button type="button" className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")} aria-pressed={device === "desktop"}>Desktop</button></div></div>
    {!result || result.status !== "tested" ? <div className="emptyState"><b>{result?.status === "not_tested" ? "Lighthouse was unavailable for this profile." : "No Lighthouse result was saved for this profile."}</b>{(result?.reason || result?.error) && <p>{result.reason || result.error}</p>}</div> : <>
      <div className="ownerLighthouseMeta"><span>Tested URL: <a href={result.finalUrl || result.requestedUrl} target="_blank" rel="noreferrer">{result.finalUrl || result.requestedUrl || "—"}</a></span><span>Version: {result.lighthouseVersion || "—"}</span><span>Tested: {dateValue(result.fetchTime)}</span><span>Strategy: {pretty(result.strategy || device)}</span></div>
      <div className="ownerLighthouseScores">{Object.entries(labels).map(([key, label]) => <div key={key}><span>{label}</span><b>{result.scores?.[key] == null ? "—" : `${result.scores[key]}/100`}</b></div>)}</div>
      <h4>Performance metrics</h4><div className="ownerLighthouseMetrics">{Object.entries(result.metrics || {}).map(([id, metric]) => <div key={id}><span>{metricLabels[id] || metric.title || pretty(id)}</span><b>{metric.displayValue || "Not available"}</b><small>{metric.score == null ? "Diagnostic metric" : `Audit score ${metric.score}/100`}</small></div>)}</div>
      <details className="ownerReportChecks"><summary>Opportunities to improve ({result.opportunities?.length || 0})</summary>{result.opportunities?.length ? result.opportunities.map((item) => <article className="ownerLighthouseItem" key={item.id}><h5>{item.title} <span>{item.displayValue || ""}</span></h5><p>{item.description}</p>{(item.savingsMs || item.savingsBytes) && <p><b>Potential savings:</b> {item.savingsMs ? `${(item.savingsMs / 1000).toFixed(2)} seconds` : ""}{item.savingsMs && item.savingsBytes ? " · " : ""}{item.savingsBytes ? `${(item.savingsBytes / 1024).toFixed(1)} KB` : ""}</p>}{item.items?.length > 0 && <ul>{item.items.map((entry, index) => <li key={index}>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.url}</a> : entry.label || "Affected resource"}{entry.wastedBytes ? ` · ${(entry.wastedBytes / 1024).toFixed(1)} KB` : ""}</li>)}</ul>}</article>) : <p className="muted">No Lighthouse opportunities were returned.</p>}</details>
      <details className="ownerReportChecks"><summary>Lighthouse diagnostics ({result.diagnostics?.length || 0})</summary>{result.diagnostics?.length ? <ul>{result.diagnostics.map((item) => <li key={item.id}><b>{item.title}</b>{item.displayValue && ` · ${item.displayValue}`}<br/><span>{item.description}</span></li>)}</ul> : <p className="muted">No diagnostics were returned.</p>}</details>
      <details className="ownerReportChecks"><summary>Complete saved Lighthouse data</summary><pre>{jsonValue(result)}</pre></details>
    </>}
  </section>;
}

function AuditDetails({ report, onClose, panelRef }) {
  const accessibility = report.type === "accessibility";
  const findings = accessibility ? (report.findings || []) : (report.issues || []);
  return <section className="card ownerAuditDetails" ref={panelRef} tabIndex={-1} aria-label="Selected audit details"><div className="auditComplete reportSummaryBanner"><span className="completeMark" aria-hidden="true">✓</span><div><ReportTitle as="h2" url={report.websiteUrl || report.finalUrl || report.requestedUrl} accessibility={accessibility}/><p className="reportSummaryMeta"><span>{report.websiteUrl || report.finalUrl || report.requestedUrl}</span><span>{dateValue(report.completedAt || report.createdAt || report.startedAt)}</span></p></div><div className="auditActions"><button className="secondaryButton" onClick={onClose}>Close details</button></div></div>
    {accessibility ? <>
      <SavedRecord record={report.savedRecord} />
      <div className="infraMetricGrid"><div className="infraMetric"><span>Accessibility score</span><strong>{scoreValue(report.score)}</strong></div><div className="infraMetric"><span>Checks passed</span><strong>{report.passedChecks ?? 0}</strong><small>{report.testedChecks ?? 0} tested</small></div><div className="infraMetric"><span>Issues found</span><strong>{report.failedChecks ?? findings.length}</strong></div><div className="infraMetric"><span>Device profile</span><strong>{pretty(report.strategy)}</strong><small>{report.engine || "Automated checks"}</small></div></div>
      {report.limitations && <p className="accessibilityLimitations">{report.limitations}</p>}
      <h3 className="ownerDetailSubhead">Findings and suggested fixes</h3>
      {findings.length ? findings.map((finding, index) => <article className="recommendation ownerFinding" key={`${finding.id || finding.title}-${index}`}><div className="rowBetween"><h3>{finding.title || finding.id || "Accessibility finding"}</h3><span className={`severity ${finding.severity || "medium"}`}>{pretty(finding.severity)}</span></div><p>{finding.description}</p><div className="accessibilityMeta">{finding.wcagCriterion && <span>WCAG {finding.wcagCriterion.id} · Level {finding.wcagCriterion.level}</span>}{finding.nodeCount > 0 && <span>{finding.nodeCount} affected elements</span>}{finding.helpUrl && <a href={finding.helpUrl} target="_blank" rel="noreferrer">Guidance</a>}</div>{finding.nodes?.length > 0 && <details className="accessibilityEvidence"><summary>View affected elements</summary><div className="accessibilityNodes">{finding.nodes.map((node, nodeIndex) => <div key={nodeIndex}><code>{node.selector || "Element selector unavailable"}</code>{node.html && <pre>{node.html}</pre>}{node.explanation && <p>{node.explanation}</p>}</div>)}</div></details>}{finding.codeSuggestion && <div className="accessibilitySuggestion"><b>Suggested code ({finding.codeSuggestion.language})</b><p>{finding.codeSuggestion.note}</p><pre><code>{finding.codeSuggestion.code}</code></pre></div>}{finding.visualReference?.data && <details className="accessibilityVisualReference"><summary>See highlighted page reference</summary><figure><img src={`data:${finding.visualReference.mimeType};base64,${finding.visualReference.data}`} alt={`Highlighted reference for ${finding.title || "accessibility issue"}`} loading="lazy"/><figcaption>{finding.visualReference.note}</figcaption></figure></details>}</article>) : <div className="emptyState">No automated issues were recorded in this accessibility audit.</div>}
      {report.checks?.length > 0 && <details className="ownerReportChecks"><summary>View automated checks ({report.checks.length})</summary><ul>{report.checks.map((check, index) => <li key={`${check.id || check.title}-${index}`}><b>{pretty(check.status || (check.passed ? "passed" : "review"))}</b> · {check.title || check.id}{check.displayValue ? ` — ${check.displayValue}` : ""}</li>)}</ul></details>}
    </> : <>
      <SavedRecord record={report.savedRecord} />
      <div className="infraMetricGrid"><div className="infraMetric"><span>AI visibility</span><strong>{scoreValue(report.summary?.aiVisibilityScore)}</strong></div><div className="infraMetric"><span>Overall score</span><strong>{scoreValue(report.overallScore)}</strong></div><div className="infraMetric"><span>Pages crawled</span><strong>{report.pages?.length ?? 0}</strong></div><div className="infraMetric"><span>Recommendations</span><strong>{report.issues?.length ?? 0}</strong></div></div>
      {report.summary && <details className="ownerReportChecks"><summary>Complete audit summary</summary><pre>{jsonValue(report.summary)}</pre></details>}
      {report.categoryScores && <><h3 className="ownerDetailSubhead">Category scores</h3><div className="ownerCategoryScores">{Object.entries(report.categoryScores).map(([category, score]) => <div key={category}><span>{pretty(category)}</span><b>{scoreValue(score)}</b></div>)}</div></>}
      <LighthouseResults pagespeed={report.summary?.pagespeed} />
      <h3 className="ownerDetailSubhead">Findings and recommendations</h3>
      {findings.length ? findings.map((finding, index) => <article className="recommendation ownerFinding" key={finding._id || index}><div className="rowBetween"><h3>{finding.title}</h3><span className={`severity ${finding.severity || "medium"}`}>{pretty(finding.severity)}</span></div><p>{finding.description}</p>{finding.recommendation && <p><b>Recommended fix:</b> {finding.recommendation}</p>}{finding.affectedUrls?.length > 0 && <p><b>Affected pages:</b> {finding.affectedUrls.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer"> {url}</a>)}</p>}{(finding.implementationSteps?.length > 0 || finding.effort || finding.impact || finding.verification) && <ul>{finding.implementationSteps?.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}{finding.effort && <li>Effort: {finding.effort}</li>}{finding.impact && <li>Impact: {finding.impact}</li>}{finding.verification && <li>Verification: {finding.verification}</li>}</ul>}{finding.evidence && <details className="accessibilityEvidence"><summary>Evidence</summary><pre>{jsonValue(finding.evidence)}</pre></details>}</article>) : <div className="emptyState">No findings were recorded in this AI visibility audit.</div>}
      {report.pages?.length > 0 && <details className="ownerPagesSection"><summary>All crawled pages ({report.pages.length})</summary><p className="muted">Open any page below to inspect all metadata, links, images, structured data, headers, and other crawl results saved for it.</p>{report.pages.map((page, index) => <CrawledPage page={page} key={page._id || page.url || index} />)}</details>}
    </>}
  </section>;
}

export default function AuditHistoryDashboard() {
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleteBusyId, setDeleteBusyId] = useState("");
  const [detailBusyId, setDetailBusyId] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);
  const detailsPanelRef = useRef(null);
  const [error, setError] = useState("");
  const [audits, setAudits] = useState({ aiAudits: [], accessibilityAudits: [] });
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    if (selectedReport) window.scrollTo({ top: 0, behavior: "auto" });
  }, [selectedReport]);

  async function loadHistory(secret = password) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/audit-history", { headers: { "x-audit-admin-password": secret }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load audit history.");
      setAudits(data);
      setUnlocked(true);
    } catch (err) {
      setError(err.message || "Could not load audit history.");
    } finally {
      setBusy(false);
    }
  }

  const rows = useMemo(() => [
    ...(audits.aiAudits || []).map((audit) => ({ ...audit, type: "ai", kind: "AI visibility", date: audit.startedAt, score: audit.aiVisibilityScore, secondaryScore: audit.overallScore, issues: null })),
    ...(audits.accessibilityAudits || []).map((audit) => ({ ...audit, type: "accessibility", kind: "Accessibility", date: audit.createdAt, score: audit.score, secondaryScore: null, issues: audit.failedChecks })),
  ].filter((audit) => filter === "all" || audit.type === filter).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)), [audits, filter]);

  async function submit(event) {
    event.preventDefault();
    await loadHistory(password);
  }

  async function deleteRecord(audit) {
    const confirmed = window.confirm(`Permanently delete this ${audit.kind} audit for ${audit.websiteUrl}?`);
    if (!confirmed) return;
    const key = `${audit.type}-${audit.id}`;
    setDeleteBusyId(key);
    setError("");
    try {
      const response = await fetch("/api/admin/audit-history", {
        method: "DELETE",
        headers: { "content-type": "application/json", "x-audit-admin-password": password },
        body: JSON.stringify({ type: audit.type, id: audit.id }),
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete this audit.");
      setAudits((current) => audit.type === "ai"
        ? { ...current, aiAudits: current.aiAudits.filter((item) => item.id !== audit.id) }
        : { ...current, accessibilityAudits: current.accessibilityAudits.filter((item) => item.id !== audit.id) });
    } catch (err) {
      setError(err.message || "Could not delete this audit.");
    } finally {
      setDeleteBusyId("");
    }
  }

  async function viewDetails(audit) {
    const key = `${audit.type}-${audit.id}`;
    setDetailBusyId(key);
    setError("");
    try {
      const query = new URLSearchParams({ type: audit.type, id: audit.id });
      const response = await fetch(`/api/admin/audit-history?${query}`, { headers: { "x-audit-admin-password": password }, cache: "no-store" });
      const report = await response.json();
      if (!response.ok) throw new Error(report.error || "Could not load this audit report.");
      setSelectedReport(report);
    } catch (err) {
      setError(err.message || "Could not load this audit report.");
    } finally {
      setDetailBusyId("");
    }
  }

  async function updateOwnerIssue(issueId, status) {
    const response = await fetch("/api/admin/audit-history", {
      method: "PATCH",
      headers: { "content-type": "application/json", "x-audit-admin-password": password },
      body: JSON.stringify({ auditId: selectedReport.id, issueId, status }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not update the finding.");
    return result;
  }

  if (selectedReport) {
    const { savedRecord, type, ...snapshot } = selectedReport;
    return <AuditApp key={type + "-" + selectedReport.id} initialView={type}
      sharedSnapshot={{ type, snapshot }} ownerReport
      onCloseOwnerReport={() => setSelectedReport(null)}
      onOwnerIssueStatus={updateOwnerIssue} />;
  }

  if (!unlocked) return <main className="infraPage"><SiteNavigation/><header className="infraHeader"><div><p className="eyebrow">OWNER VIEW · PRIVATE</p><h1>All audit history</h1><p>Review saved AI visibility and accessibility audits across visitors.</p></div><a href="/" className="infraBack">← Main site</a></header><section className="infraLock card"><div className="infraLockIcon" aria-hidden="true">▤</div><p className="eyebrow">OWNER ACCESS</p><h2>Enter your password</h2><p className="muted">This page combines every visitor’s saved audit history.</p><form onSubmit={submit}><label htmlFor="audit-admin-password">Password</label><input id="audit-admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter password" required/><button disabled={busy || !password}>{busy ? "Checking…" : "View all audit history"}</button></form>{error && <p role="alert" className="error">{error}</p>}</section></main>;

  return <main className="infraPage"><SiteNavigation/><header className="infraHeader"><div><p className="eyebrow">OWNER VIEW · PRIVATE</p><h1>All audit history</h1><p>Saved AI visibility and accessibility audits from every browser profile.</p></div><div className="infraHeaderActions"><a href="/" className="infraBack">← Main site</a><button onClick={() => loadHistory()} disabled={busy}>{busy ? "Refreshing…" : "Refresh history"}</button></div></header>
    {error && <div className="infraError" role="alert">{error}</div>}
    <section className="card adminHistoryCard"><div className="infraSectionTitle"><div><p className="eyebrow">COMPLETE AUDIT RECORD</p><h2>All saved audits</h2><p className="muted">Visitor histories remain separate in the regular audit tabs. This private view gathers them together for you.</p></div><span className="countBadge">{rows.length} audits</span></div>
      <div className="adminHistoryFilters"><label htmlFor="history-type-filter">Audit type</label><select id="history-type-filter" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All audit types</option><option value="ai">AI visibility</option><option value="accessibility">Accessibility</option></select></div>
      {!rows.length ? <div className="emptyState">No saved audits yet.</div> : <div className="tableWrap"><table className="adminHistoryTable"><thead><tr><th>Website</th><th>Audit type</th><th>Status</th><th>Score</th><th>Issues</th><th>Audited</th><th>Owner</th><th>Actions</th></tr></thead><tbody>{rows.map((audit) => {const key = `${audit.type}-${audit.id}`; const running = audit.type === "ai" && audit.status === "running"; return <tr key={key}><td><a href={audit.websiteUrl} target="_blank" rel="noreferrer">{audit.websiteUrl}</a>{audit.type === "accessibility" && <small>{audit.strategy || "mobile"} profile</small>}</td><td>{audit.kind}</td><td><span className={`status ${audit.status === "completed" || audit.status === "tested" ? "good" : audit.status === "queued" || audit.status === "running" ? "warn" : "bad"}`}>{audit.status || "unknown"}</span></td><td>{scoreValue(audit.score)}{audit.secondaryScore != null && <small>Overall {scoreValue(audit.secondaryScore)}</small>}</td><td>{audit.issues == null ? "—" : audit.issues}</td><td>{dateValue(audit.date)}</td><td>{audit.ownerName || (audit.ownerId === "legacy" ? "Earlier record" : audit.ownerId.slice(0, 8))}</td><td><div className="adminHistoryActions"><button className="secondaryButton" onClick={() => viewDetails(audit)} disabled={detailBusyId === key}>{detailBusyId === key ? "Loading…" : "View details"}</button><button className="adminDeleteButton" onClick={() => deleteRecord(audit)} disabled={deleteBusyId === key || running} title={running ? "Wait for the audit to finish" : "Delete this audit record"}>{deleteBusyId === key ? "Deleting…" : "Delete"}</button></div></td></tr>;})}</tbody></table></div>}
    </section>

  </main>;
}
