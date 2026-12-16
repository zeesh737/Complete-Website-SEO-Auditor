"use client";
import { useState } from "react";
import EvidenceData from "./EvidenceData";

const clean = s => String(s || "").replaceAll("_", " ");
const pageKey = url => { try { const u = new URL(url); u.hash = ""; return u.href.replace(/\/$/, ""); } catch { return url; } };
export function pageChecks(p) {
  if (p.fetchStatus !== "success") return [];
  return [
    ["HTTP 200", p.statusCode === 200],
    ["Title present", !!p.title],
    ["Description present", !!p.metaDescription],
    ["One H1", p.headings?.h1?.length === 1],
    ["Canonical present", !!p.canonical],
    ["Image alt text", (p.images || []).every(i => i.alt !== null && i.alt !== undefined)],
  ];
}
function pageScore(p) {
  const checks = pageChecks(p);
  return checks.length ? Math.round(checks.filter(([, pass]) => pass).length / checks.length * 100) : null;
}
function indexability(p) {
  if (p.fetchStatus !== "success") return "Unknown";
  if (p.statusCode !== 200) return "Review HTTP status";
  return /\b(noindex|none)\b/i.test(p.robotsMeta || "") ? "Noindex directive" : "No noindex in HTML";
}
function fencedBlock(value, language = "") {
  const text = String(value ?? "");
  const runs = text.match(/`+/g) || [];
  const fence = "`".repeat(Math.max(3, ...runs.map(run => run.length + 1)));
  return fence + language + "\n" + text + "\n" + fence;
}

function developerTaskMarkdown(issue, index) {
  const urls = (issue.affectedUrls || []).map(url => "- " + url).join("\n") || "- No affected URL recorded";
  const steps = (issue.implementationSteps || []).map((step, i) => (i + 1) + ". " + step).join("\n");
  const heading = index == null ? "# " : "## " + (index + 1) + ". ";
  return [
    heading + (issue.title || "Audit finding"),
    "- Severity: " + (issue.severity || "Not rated"),
    "- Category: " + clean(issue.category || "Uncategorized"),
    "- Status: " + (issue.status || "open"),
    "- Effort: " + (issue.effort || "Not estimated"),
    ...(issue.scoreImpact == null ? [] : ["- Potential score impact: " + issue.scoreImpact + " (heuristic)"]),
    "\n### Why it matters\n\n" + (issue.description || "Review the evidence below."),
    "\n### Affected URLs\n\n" + urls,
    "\n### Suggested fix\n\n" + (issue.recommendation || "Review the affected pages."),
    ...(steps ? ["\n### Implementation steps\n\n" + steps] : []),
    ...(issue.codeExample ? ["\n### Example code\n\n" + fencedBlock(issue.codeExample, "html")] : []),
    "\n### Verification\n\n" + (issue.verification || "Re-run the audit and confirm the finding no longer appears."),
    "\n### Evidence\n\n" + fencedBlock(JSON.stringify(issue.evidence || {}, null, 2), "json"),
    "\n### Complete finding data\n\n" + fencedBlock(JSON.stringify(issue, null, 2), "json"),
  ].join("\n") + "\n";
}

function downloadDeveloperMarkdown(body, filename) {
  const url = URL.createObjectURL(new Blob([body], {type:"text/markdown;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename + ".md";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SectionTaskExport({ issues, title, filename, websiteUrl }) {
  function exportSection() {
    const intro = "# " + title + "\n\n" +
      (websiteUrl ? "Website: " + websiteUrl + "\n\n" : "") +
      "Findings included: " + issues.length + "\n\n";
    downloadDeveloperMarkdown(intro + issues.map((issue, index) => developerTaskMarkdown(issue, index)).join("\n---\n\n"), filename);
  }
  return <button type="button" className="sectionTaskExport" disabled={!issues.length} onClick={exportSection}>
    Export {title} ↓
  </button>;
}

export function EvidencePreview({ issue }) {
  const examples = issue.evidence?.elementExamples || [];
  return <div className="findingPreview">
    {examples.map((entry, i) => <div className="elementEvidence" key={i}><b>Captured HTML · {entry.url}</b>
      {(entry.elements || []).map((el, j) => <div key={j}><small>{el.type}</small><pre><code>{el.html}</code></pre></div>)}
    </div>)}
    {issue.codeExample && <details className="elementEvidence"><summary>Example fix</summary><pre><code>{issue.codeExample}</code></pre></details>}
  </div>;
}

function PageExplorer({ pages, issues }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const filtered = pages.filter(p => p.url.toLowerCase().includes(query.toLowerCase()));
  const page = pages.find(p => p.url === selected);
  const related = page ? issues.filter(i => (i.affectedUrls || []).some(u => pageKey(u) === pageKey(page.url))) : [];
  return <section className="card intelligencePanel">
    <p className="eyebrow">PAGE INTELLIGENCE</p><h2>Crawled page explorer</h2>
    <p className="muted">Inspect the HTML captured during this audit. Scores below summarize six basic page checks.</p>
    <label className="intelField">Search crawled URLs<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter by URL"/></label>
    <div className="intelSplit"><div className="intelList" role="group" aria-label="Crawled pages">
      {filtered.map(p => <button key={p.url} type="button" aria-pressed={selected === p.url} onClick={() => setSelected(p.url)}><span>{p.url}</span><b>{pageScore(p) == null ? "—" : pageScore(p) + "/100"}</b></button>)}
      {!filtered.length && <p>No matching pages.</p>}
    </div><div className="intelDetail">
      {!page ? <p>Select a URL to inspect its metadata, links and evidence.</p> : <>
        <h3>{page.title || "Untitled page"}</h3><p className="muted">{page.url}</p>
        <dl className="intelFacts"><div><dt>Indexability signal</dt><dd>{indexability(page)}</dd></div><div><dt>HTTP status</dt><dd>{page.statusCode ?? "Unavailable"}</dd></div><div><dt>Canonical</dt><dd>{page.canonical || "Not found"}</dd></div><div><dt>Internal links</dt><dd>{page.internalLinks?.length ?? 0}</dd></div><div><dt>Structured data blocks</dt><dd>{page.structuredData?.length ?? 0}</dd></div><div><dt>Meta description</dt><dd>{page.metaDescription || "Not found"}</dd></div></dl>
        <ul>{pageChecks(page).map(([name, pass]) => <li key={name}>{pass ? "✓" : "Needs review"} · {name}</li>)}</ul>
        <details><summary>Headings and internal links</summary><EvidenceData value={{headings:page.headings, internalLinks:page.internalLinks}}/></details>
        <details><summary>Structured data</summary><EvidenceData value={page.structuredData || []}/></details>
        <h4>Captured element evidence</h4>
        {page.elementEvidence?.length ? page.elementEvidence.map((e, i) => <div className="elementEvidence" key={i}><b>{e.type}</b><pre><code>{e.html}</code></pre></div>) : <p className="muted">No element snippets were saved. Run a new audit to collect them.</p>}
        <h4>Findings linked to this URL</h4>{related.length ? related.map(i => <div key={i._id} className="elementEvidence"><b>{i.title}</b><p>{i.description}</p></div>) : <p>No findings explicitly linked to this URL.</p>}
      </>}
    </div></div>
  </section>;
}

function InsightCharts({ audit, issues }) {
  const [selectedSeverity, setSelectedSeverity] = useState("");
  const severities = ["critical","high","medium","low"];
  const counts = severities.map(s => issues.filter(i => i.severity === s).length);
  const max = Math.max(1, ...counts);
  const devices = ["mobile","desktop"];
  return <section className="card intelligencePanel"><p className="eyebrow">AUDIT AT A GLANCE</p><h2>Finding and performance overview</h2>
    <div className="intelCharts"><div><h3>Findings by severity</h3>{severities.map((s, i) => <div className="intelBar" key={s}><button type="button" className="severityChartButton" aria-pressed={selectedSeverity === s} onClick={() => setSelectedSeverity(selectedSeverity === s ? "" : s)}>{clean(s)}</button><meter min="0" max={max} value={counts[i]} aria-label={s + " findings"}/><b>{counts[i]}</b></div>)}</div>
    <div><h3>PageSpeed performance</h3>{devices.map(d => { const score = audit.summary?.pagespeed?.[d]?.scores?.performance; return <div className="intelBar" key={d}><span>{d}</span>{score == null ? <span>Not tested</span> : <><meter min="0" max="100" value={score} aria-label={d + " performance score"}/><b>{score}/100</b></>}</div>; })}</div></div>
    <p className="muted">Counts reflect this audit. Performance scores are lab results for each device profile.</p>
  </section>;
}

export default function IntelligenceWorkspace({ audit, pages, issues }) {
  if (audit.status !== "completed") return null;
  return <div className="intelligenceWorkspace">
    <InsightCharts audit={audit} issues={issues}/>
    <details className="intelDisclosure"><summary>Explore crawled pages and element evidence</summary><PageExplorer pages={pages} issues={issues}/></details>
  </div>;
}
