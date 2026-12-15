"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

const clean = s => String(s || "").replaceAll("_", " ");
const host = url => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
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
export function exportTask(issue) {
  const urls = (issue.affectedUrls || []).map(u => `- ${u}`).join("\n") || "- No affected URL recorded";
  const evidence = JSON.stringify(issue.evidence || {}, null, 2).replaceAll("`", "’");
  const body = `# ${issue.title}\n\n- Severity: ${issue.severity || "Not rated"}\n- Category: ${clean(issue.category)}\n- Effort: ${issue.effort || "Not estimated"}\n\n## Why it matters\n\n${issue.description || "Review the evidence below."}\n\n## Affected URLs\n\n${urls}\n\n## Evidence\n\n\`\`\`json\n${evidence}\n\`\`\`\n\n## Suggested fix\n\n${issue.recommendation || "Review the affected pages."}\n\n${(issue.implementationSteps || []).map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n${issue.codeExample ? "## Example code\n\n\`\`\`html\n" + issue.codeExample + "\n\`\`\`\n\n" : ""}## Verification\n\n${issue.verification || "Re-run the audit and confirm the finding no longer appears."}\n`;
  const url = URL.createObjectURL(new Blob([body], {type:"text/markdown;charset=utf-8"}));
  const a = document.createElement("a"); a.href = url; a.download = (issue.title || "audit-task").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 70) + ".md";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function TaskExport({ issue }) {
  return <button type="button" className="secondaryButton" onClick={() => exportTask(issue)}>Export developer task ↓</button>;
}

export function EvidencePreview({ issue }) {
  const examples = issue.evidence?.elementExamples || [];
  return <div className="findingPreview">
    {examples.map((entry, i) => <div className="elementEvidence" key={i}><b>Captured HTML · {entry.url}</b>
      {(entry.elements || []).map((el, j) => <div key={j}><small>{el.type}</small><pre>{el.html}</pre></div>)}
    </div>)}
    {issue.codeExample && <details className="elementEvidence"><summary>Example fix</summary><pre>{issue.codeExample}</pre></details>}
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
    <div className="intelSplit"><div className="intelList" aria-label="Crawled pages">
      {filtered.map(p => <button key={p.url} type="button" aria-pressed={selected === p.url} onClick={() => setSelected(p.url)}><span>{p.url}</span><b>{pageScore(p) == null ? "—" : pageScore(p) + "/100"}</b></button>)}
      {!filtered.length && <p>No matching pages.</p>}
    </div><div className="intelDetail">
      {!page ? <p>Select a URL to inspect its metadata, links and evidence.</p> : <>
        <h3>{page.title || "Untitled page"}</h3><p className="muted">{page.url}</p>
        <dl className="intelFacts"><div><dt>Indexability signal</dt><dd>{indexability(page)}</dd></div><div><dt>HTTP status</dt><dd>{page.statusCode ?? "Unavailable"}</dd></div><div><dt>Canonical</dt><dd>{page.canonical || "Not found"}</dd></div><div><dt>Internal links</dt><dd>{page.internalLinks?.length ?? 0}</dd></div><div><dt>Structured data blocks</dt><dd>{page.structuredData?.length ?? 0}</dd></div><div><dt>Meta description</dt><dd>{page.metaDescription || "Not found"}</dd></div></dl>
        <ul>{pageChecks(page).map(([name, pass]) => <li key={name}>{pass ? "✓" : "Needs review"} · {name}</li>)}</ul>
        <details><summary>Headings and internal links</summary><pre>{JSON.stringify({headings:page.headings, internalLinks:page.internalLinks}, null, 2)}</pre></details>
        <details><summary>Structured data</summary><pre>{JSON.stringify(page.structuredData || [], null, 2)}</pre></details>
        <h4>Captured element evidence</h4>
        {page.elementEvidence?.length ? page.elementEvidence.map((e, i) => <div className="elementEvidence" key={i}><b>{e.type}</b><pre>{e.html}</pre></div>) : <p className="muted">No element snippets were saved. Run a new audit to collect them.</p>}
        <h4>Findings linked to this URL</h4>{related.length ? related.map(i => <div key={i._id} className="elementEvidence"><b>{i.title}</b><p>{i.description}</p><TaskExport issue={i}/></div>) : <p>No findings explicitly linked to this URL.</p>}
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

function CompetitorPanel({ audit, history, call }) {
  const [url, setUrl] = useState("");
  const [otherId, setOtherId] = useState("");
  const [other, setOther] = useState(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [options, setOptions] = useState([]);
  const [optionsBusy, setOptionsBusy] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [reload, setReload] = useState(0);
  const timer = useRef(null);
  useEffect(() => {
    let cancelled = false;
    async function fetchOptions() {
      setOptionsBusy(true); setOptionsError("");
      const collected = [];
      let cursor = "";
      try {
        do {
          const result = await call("/api/audits/compare-options" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""));
          if (cancelled) return;
          collected.push(...result.items);
          cursor = result.nextCursor;
        } while (cursor);
        if (!cancelled) setOptions(collected);
      } catch (e) {
        if (!cancelled) setOptionsError(e.message || "Unable to load saved audits.");
      } finally {
        if (!cancelled) setOptionsBusy(false);
      }
    }
    fetchOptions();
    return () => { cancelled = true; };
  }, [audit.id, call, reload]);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function load(id) {
    clearTimeout(timer.current); setError(""); setPending(id);
    try {
      const a = await call("/api/audits/" + id);
      if (a.status === "completed") { setOther(a); setPending(""); setReload(n => n + 1); }
      else if (a.status === "failed") { setError(a.error || "Competitor audit failed."); setPending(""); }
      else timer.current = setTimeout(() => load(id), 5000);
    } catch (e) { setError(e.message); setPending(""); }
  }
  async function start(e) {
    e.preventDefault(); setError(""); setPending("starting");
    try { const r = await call("/api/audits", {method:"POST", body:JSON.stringify({websiteUrl:url})}); await load(r.auditId); }
    catch (e) { setError(e.message); setPending(""); }
  }
  const categories = ["ai_visibility","technical","content","structured_data","ai_discovery","performance"];
  const value = (a, c) => c === "ai_visibility" ? a?.aiVisibilityScore ?? a?.summary?.aiVisibilityScore : a?.categoryScores?.[c];
  return <section className="card intelligencePanel"><p className="eyebrow">BENCHMARKING</p><h2>Competitor comparison</h2>
    <p><Link className="compareModuleLink" href={"/compare?baseline=" + encodeURIComponent(audit.websiteUrl)}>Open two-website comparison workspace ↗</Link></p>
    <p className="muted">Compare this report with any of your completed audits, including earlier runs of the same website. Enter a URL to run a new audit for comparison.</p>
    <form className="intelForm" onSubmit={start}><label className="intelField">Website URL to audit and compare<input type="url" required placeholder="https://example.com" value={url} onChange={e => setUrl(e.target.value)}/></label><button disabled={!!pending}>{pending ? "Waiting for audit…" : "Run and compare"}</button></form>
    <div className="intelForm">
      <label className="intelField">Choose a saved audit
        <select value={otherId} onChange={e => setOtherId(e.target.value)} disabled={optionsBusy}>
          <option value="">{optionsBusy ? "Loading saved audits…" : "Select a completed audit"}</option>
          <optgroup label="Other runs of this website">
            {options.filter(h => h.id !== audit.id && host(h.websiteUrl) === host(audit.websiteUrl)).map(h =>
              <option key={h.id} value={h.id}>{h.websiteUrl} · {new Date(h.startedAt).toLocaleString()} · AI {h.aiVisibilityScore ?? "—"}</option>)}
          </optgroup>
          <optgroup label="Other websites">
            {options.filter(h => h.id !== audit.id && host(h.websiteUrl) !== host(audit.websiteUrl)).map(h =>
              <option key={h.id} value={h.id}>{h.websiteUrl} · {new Date(h.startedAt).toLocaleString()} · AI {h.aiVisibilityScore ?? "—"}</option>)}
          </optgroup>
        </select>
      </label>
      {!optionsBusy && !optionsError && !options.some(h => h.id !== audit.id) && <p className="muted">No other completed audits are available yet.</p>}
      {optionsError && <p role="alert" className="error">{optionsError} <button type="button" onClick={() => setReload(n => n + 1)}>Retry</button></p>}
      <button type="button" disabled={!otherId || !!pending || optionsBusy} onClick={() => load(otherId)}>Compare selected audit</button>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    {other && <><h3>{host(audit.websiteUrl)} · {new Date(audit.startedAt).toLocaleString()} vs {host(other.websiteUrl)} · {new Date(other.startedAt).toLocaleString()}</h3><div className="tableWrap"><table><thead><tr><th scope="col">Signal</th><th scope="col">Your site</th><th scope="col">Selected audit</th><th scope="col">Difference</th></tr></thead><tbody>{categories.map(c => { const a = value(audit,c), b = value(other,c); return <tr key={c}><th scope="row">{clean(c)}</th><td>{a ?? "Not tested"}</td><td>{b ?? "Not tested"}</td><td>{a == null || b == null ? "—" : b > a ? `Selected +${(b-a).toFixed(1)}` : a > b ? `Your site +${(a-b).toFixed(1)}` : "Even"}</td></tr>; })}</tbody></table></div><p className="muted">Compare test coverage and audit dates before interpreting differences. Higher scores indicate stronger measured signals.</p><ul>{categories.filter(c => value(audit,c) != null && value(other,c) != null && value(other,c) > value(audit,c)).map(c => <li key={c}>Review {clean(c)} — the selected audit scored higher on the tested checks.</li>)}</ul></>}
  </section>;
}

export default function IntelligenceWorkspace({ audit, pages, issues, history, call }) {
  if (audit.status !== "completed") return null;
  return <div className="intelligenceWorkspace">
    <InsightCharts audit={audit} issues={issues}/>
    <details className="intelDisclosure"><summary>Explore crawled pages and element evidence</summary><PageExplorer pages={pages} issues={issues}/></details>
    <details className="intelDisclosure"><summary>Compare a competitor</summary><CompetitorPanel audit={audit} history={history} call={call}/></details>
  </div>;
}
