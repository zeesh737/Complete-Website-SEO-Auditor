"use client";

import ActionIcon from "./ActionIcon";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import MobileNavMenu from "./MobileNavMenu";

const storageKey = "audit-studio-comparison-v1";
const labels = {
  ai_visibility: "AI visibility", technical: "Technical SEO", content: "Content",
  structured_data: "Structured data", ai_discovery: "AI discovery",
  ai_crawler: "AI crawler access", entity: "Entity signals", brand_authority: "Brand references",
  performance: "Performance"
};
const severities = ["critical", "high", "medium", "low"];
function hostname(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } }
function normalize(value) {
  const raw = value.trim();
  const url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : "https://" + raw);
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) throw Error("Enter valid public HTTP or HTTPS URLs.");
  url.hash = "";
  return url.href;
}
async function api(path, options = {}) {
  const response = await fetch("/api/" + path, { ...options, cache: "no-store", headers: { "Content-Type": "application/json" } });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { throw Error("The audit service returned an unreadable response. Please retry."); }
  if (!response.ok) throw Error(data.error || "The audit request failed.");
  return data;
}
function value(audit, key) {
  if (key === "ai_visibility") return audit?.aiVisibilityScore ?? audit?.summary?.aiVisibilityScore ?? null;
  if (key === "performance") {
    const scores = ["mobile", "desktop"].map(d => audit?.summary?.pagespeed?.[d]?.scores?.performance).filter(Number.isFinite);
    return scores.length ? Math.round(scores.reduce((a,b) => a+b,0) / scores.length * 10) / 10 : null;
  }
  return audit?.categoryScores?.[key] ?? null;
}
function CompareIllustration() {
  return <div className="compareIllustration" aria-hidden="true">
    <div className="compareOrbit orbitOne"/><div className="compareOrbit orbitTwo"/>
    <div className="compareVizLabel"><i/> BENCHMARK PREVIEW</div>
    <div className="compareVizCards">
      {["A","B"].map((letter,i) => <div className={"compareVizCard vizCard"+letter} key={letter}>
        <div className="vizCardTop"><b>{letter}</b><span>Website {letter}</span></div>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 150 48" preserveAspectRatio="none"><path className="vizGrid" d="M0 15H150 M0 32H150"/>
          <path className="vizLine" d={i ? "M0 39 L22 32 L42 35 L63 19 L83 25 L104 12 L125 18 L150 5" : "M0 37 L22 29 L43 33 L65 23 L84 26 L105 15 L126 19 L150 8"}/></svg>
        <div className="vizBars"><i/><i/><i/></div>
      </div>)}
    </div>
    <div className="compareVizFoot"><span className="vizPulse"/> Side-by-side signals</div>
  </div>;
}
function ComparisonProgress({ jobs, results, progress, busy }) {
  return <section className="compareLoading" aria-label="Comparison progress" aria-busy={busy}>
    <div className="compareLoadingHeading"><span className={busy ? "compareSpinner" : "compareDoneIcon"} aria-hidden="true">{busy ? "" : "✓"}</span>
      <div><h3>{busy ? "Building your comparison" : results.every(Boolean) ? "Comparison complete" : "Audit progress"}</h3>
      <p>{busy ? "We’ll show the report when both audits finish. You can leave this tab open." : "Status of the two website audits."}</p></div></div>
    <div className="compareProgress">{jobs.map((job,i) => {
      const item = progress[i], complete = Boolean(results[i]), percent = complete ? 100 : Number.isFinite(item?.percent) ? Math.max(0,Math.min(100,item.percent)) : null;
      const status = complete ? "Completed" : item?.status === "running" ? "Running" : job ? "Queued" : "Not started";
      return <div key={i}><div className="compareProgressTop"><b>Website {i ? "B" : "A"}</b><span className={"compareStatus "+(complete ? "isDone" : "")}>{status}</span></div>
        <span className="compareProgressMessage">{complete ? "Results ready" : item?.message || (job ? "Waiting for audit worker" : "Awaiting submission")}</span>
        {percent != null && <div className="compareProgressMeter"><progress max="100" value={percent} aria-label={`Website ${i ? "B" : "A"} audit progress`}/><small>{percent}%</small></div>}
      </div>;
    })}</div>
    <span className="visuallyHidden" role="status">{results.every(Boolean) ? "Both audits completed." : busy ? "Comparison is running." : "Comparison paused."}</span>
  </section>;
}
function ComparisonResults({ left, right }) {
  const [exporting,setExporting] = useState(false);
  const [exportError,setExportError] = useState("");
  async function exportPdf() {
    setExporting(true); setExportError("");
    try {
      const { downloadComparison } = await import("./comparePdf");
      downloadComparison({left,right,labels,severities,value,hostname});
    } catch { setExportError("The PDF could not be generated. Please try again."); }
    finally { setExporting(false); }
  }
  const keys = Object.keys(labels).filter(k => value(left.audit,k) != null || value(right.audit,k) != null);
  const count = (items, severity) => items.filter(i => i.severity === severity).length;
  const diff = (a,b) => a == null || b == null ? null : Math.round((b-a)*10)/10;
  const overall = diff(left.audit.overallScore, right.audit.overallScore);
  const issueKey = item => `${item.category || ""}:${item.title || ""}`.toLowerCase().replace(/\s+/g, " ").trim();
  const uniqueIssues = items => [...new Map(items.map(item => [issueKey(item), item])).values()];
  const leftUnique = uniqueIssues(left.issues), rightUnique = uniqueIssues(right.issues);
  const rightKeys = new Set(rightUnique.map(issueKey)), leftKeys = new Set(leftUnique.map(issueKey));
  const onlyLeft = leftUnique.filter(item => !rightKeys.has(issueKey(item)));
  const onlyRight = rightUnique.filter(item => !leftKeys.has(issueKey(item)));
  const sharedFindings = leftUnique.filter(item => rightKeys.has(issueKey(item)));
  return <section className="compareResults" aria-labelledby="compare-results-title">
    <div className="compareResultsHeader"><div><p className="homeEyebrow">AUDIT RESULTS</p><h2 id="compare-results-title">Side-by-side comparison</h2></div>
      <button type="button" className="compareExport" onClick={exportPdf} disabled={exporting}>
        <svg focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>
        {exporting ? "Preparing PDF…" : "Export PDF"}</button></div>
    {exportError && <p role="alert" className="error">{exportError}</p>}
    <div className="compareSummary">
      {[left,right].map((side,i) => <article key={i}><small>{i ? "Website B · comparison" : "Website A · baseline"}</small>
        <h3>{hostname(side.audit.websiteUrl)}</h3><p>{side.audit.websiteUrl}</p>
        <strong>{side.audit.overallScore == null ? "Not scored" : side.audit.overallScore + "/100"}</strong>
        <span>Overall score</span><small>Completed {new Date(side.audit.completedAt || side.audit.startedAt).toLocaleString()}</small>
      </article>)}
    </div>
    {overall != null && <p className="compareInsight">Website B is {overall === 0 ? "even with Website A" : Math.abs(overall) + " points " + (overall > 0 ? "ahead of" : "behind") + " Website A"} on the overall score.</p>}
    <div className="tableWrap" tabIndex={0} role="region" aria-label="Comparison scores">
      <table><caption className="visuallyHidden">Scores and difference from website A</caption>
        <thead><tr><th scope="col">Signal</th><th scope="col">A · {hostname(left.audit.websiteUrl)}</th><th scope="col">B · {hostname(right.audit.websiteUrl)}</th><th scope="col">B minus A</th></tr></thead>
        <tbody>{keys.map(k => { const a=value(left.audit,k), b=value(right.audit,k), delta=diff(a,b);
          return <tr key={k}><th scope="row">{labels[k]}</th><td>{a == null ? "Not tested" : a + "/100"}</td><td>{b == null ? "Not tested" : b + "/100"}</td><td>{delta == null ? "Unavailable" : delta === 0 ? "Equal" : (delta > 0 ? "+" : "") + delta}</td></tr>;
        })}</tbody>
      </table>
    </div>
    <p className="muted">Performance is the average of available mobile and desktop lab scores. Missing checks are excluded. Differences can reflect test coverage or timing.</p>
    <h3>Findings by severity</h3>
    <div className="tableWrap"><table><thead><tr><th scope="col">Severity</th><th scope="col">Website A</th><th scope="col">Website B</th></tr></thead>
      <tbody>{severities.map(s => <tr key={s}><th scope="row">{s}</th><td>{count(left.issues,s)}</td><td>{count(right.issues,s)}</td></tr>)}</tbody></table></div>
    <h3>Priority findings</h3><div className="compareSummary">{[left,right].map((side,i) => <article key={i}><small>Website {i ? "B" : "A"}</small><h3>{hostname(side.audit.websiteUrl)}</h3>
      {side.issues.length ? <ol>{side.issues.slice().sort((a,b) => severities.indexOf(a.severity)-severities.indexOf(b.severity)).slice(0,5).map(issue => <li key={issue._id}><b>{issue.title}</b> <span className={`severity ${issue.severity}`}>{issue.severity}</span><p>{issue.recommendation}</p></li>)}</ol> : <p>No findings recorded.</p>}
    </article>)}</div>
    <section className="compareFindingDifferences"><div><p className="homeEyebrow">WHAT DIFFERS</p><h3>Finding overlap</h3><p className="muted">Matched by finding title and category. Similar wording may still describe different page-level cases.</p></div><div className="compareFindingColumns">{[["Only on A", onlyLeft], ["Only on B", onlyRight], ["Found on both", sharedFindings]].map(([title, items]) => <article key={title}><b>{title} <span>{items.length}</span></b>{items.length ? <ul>{items.slice(0,12).map(item => <li key={issueKey(item)}>{item.title}{item.affectedUrls?.length > 0 && <small>{item.affectedUrls.length} affected page{item.affectedUrls.length === 1 ? "" : "s"}</small>}</li>)}</ul> : <p className="muted">None in this comparison.</p>}</article>)}</div></section>
  </section>;
}

export default function CompareWorkspace() {
  const [urls,setUrls] = useState(["",""]);
  const [jobs,setJobs] = useState([null,null]);
  const [results,setResults] = useState([null,null]);
  const [busy,setBusy] = useState(false);
  const [progress,setProgress] = useState([null,null]);
  const [error,setError] = useState("");
  const [hydrated,setHydrated] = useState(false);
  const generation = useRef(0);
  const jobsRef = useRef([null,null]);
  function saveJobs(next) {
    jobsRef.current = next; setJobs(next);
    try { sessionStorage.setItem(storageKey,JSON.stringify(next)); } catch {}
  }
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const baseline = params.get("baseline");
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      const valid = Array.isArray(saved) && saved.length === 2 && saved.every(j => !j || (typeof j.id === "string" && typeof j.url === "string"));
      if (valid && (!baseline || saved[0]?.url === baseline)) {
        jobsRef.current = saved; setJobs(saved); setUrls(saved.map(j => j?.url || ""));
        if (saved.every(Boolean)) monitor(saved);
      } else if (baseline) setUrls([baseline,""]);
    } catch { if (baseline) setUrls([baseline,""]); }
    setHydrated(true);
    return () => { generation.current++; };
  }, []);
  async function monitor(initial) {
    const token = ++generation.current;
    setBusy(true); setError("");
    try {
      const nextResults = [null,null];
      while (token === generation.current) {
        const states = await Promise.all(initial.map(async (job,i) => {
          if (nextResults[i]) return "completed";
          const audit = await api("audits/" + job.id);
          if (token !== generation.current) return "cancelled";
          setProgress(prev => prev.map((v,j) => j === i ? {status:audit.status, percent:audit.progress?.percent, message:audit.progress?.message} : v));
          if (audit.status === "failed") throw Error(`Website ${i ? "B" : "A"} audit failed: ${audit.error || "Open a new comparison to retry."}`);
          if (audit.status === "completed") {
            const issues = await api("audits/" + job.id + "/issues");
            nextResults[i] = {audit,issues}; setResults(nextResults.slice());
            return "completed";
          }
          return audit.status;
        }));
        if (token !== generation.current) return;
        if (states.every(s => s === "completed")) { setBusy(false); return; }
        await new Promise(resolve => setTimeout(resolve, 4000));
      }
    } catch (e) {
      if (token === generation.current) { setError(e.message + " You can resume checking the saved jobs."); setBusy(false); }
    }
  }
  async function submit(e) {
    e.preventDefault(); setError("");
    let normalized;
    try {
      normalized = urls.map(normalize);
      if (normalized[0] === normalized[1]) throw Error("Enter two different URLs to compare.");
    } catch (err) { setError(err.message || "Enter two valid URLs."); return; }
    setBusy(true); setResults([null,null]); setProgress([null,null]);
    const next = jobsRef.current.map((job,i) => job?.url === normalized[i] ? job : null); saveJobs(next.slice());
    try {
      // Establish the browser's owner cookie before submitting either job.
      await api("audits?limit=1");
      for (let i=0;i<2;i++) {
        if (next[i]) continue;
        const r = await api("audits", { method:"POST", body:JSON.stringify({websiteUrl:normalized[i],lenses:["seo"],purpose:"comparison"}) });
        next[i] = {id:r.auditId,url:normalized[i]}; saveJobs(next.slice());
      }
      await monitor(next);
    } catch (err) {
      setError(err.message + (next.some(Boolean) ? " One audit was queued. Submit the same URLs again to retry the remaining audit, or reset to start over." : ""));
      setBusy(false);
    }
  }
  function reset() {
    generation.current++; saveJobs([null,null]); setResults([null,null]); setProgress([null,null]); setError(""); setBusy(false); setUrls(["",""]);
  }
  return <main className="compareWorkspace" id="main-content">
    <nav className="homeNav" aria-label="Comparison navigation">
      <Link className="homeNavBrand" href="/" aria-label="Audit Studio home"><span className="siteFooterMonogram siteBrandMark homeBrandMark" aria-hidden="true"><img className="brandMarkArtwork" src="/zeeshan-mark.svg" alt="" width="64" height="64"/></span><b>AUDIT STUDIO</b></Link>
      <div className="homeNavLinks desktopNavLinks"><Link href="/">Overview</Link><Link href="/ai-visibility-audit">AI visibility audit</Link><Link href="/accessibility-audit">Accessibility</Link></div>
      <div className="homeNavActions"><Link className="homeNavCompare" href="/compare" aria-current="page">Compare sites <ActionIcon name="compare"/></Link>
      <Link className="homeNavCta" href="/ai-visibility-audit">Run an audit <ActionIcon name="external"/></Link></div>
      <MobileNavMenu>
        <Link href="/">Overview</Link>
        <Link href="/ai-visibility-audit">AI visibility audit</Link>
        <Link href="/accessibility-audit">Accessibility</Link>
      </MobileNavMenu>
    </nav>
    <header className="compareHero"><div className="compareHeroCopy"><p className="homeEyebrow">WEBSITE BENCHMARKING</p><h1>Compare websites</h1><p>See how two websites stack up across search, AI readiness, and performance in one clear report.</p></div><CompareIllustration/></header>
    <section className="card compareFormCard"><h2>Set up your comparison</h2>
      <form onSubmit={submit}>
        <div className="compareFields">{["Your website · A","Competitor or second website · B"].map((label,i) => <label className="intelField" key={i}>{label}
          <input type="text" inputMode="url" required value={urls[i]} disabled={busy} onChange={e => setUrls(prev => prev.map((v,j) => i===j ? e.target.value : v))} placeholder={i ? "https://competitor.com" : "https://yourwebsite.com"}/>
        </label>)}</div>
        <div className="compareActions"><button type="submit" disabled={busy || !hydrated}>{busy ? "Comparing…" : "Run comparison"}</button>
          {jobs.every(Boolean) && !busy && !results.every(Boolean) && <button type="button" className="secondaryButton" onClick={() => monitor(jobsRef.current)}>Resume checks</button>}
          <button type="button" className="secondaryButton" disabled={busy} onClick={reset}>Reset</button>
        </div>
      </form>
      <p className="muted">See how the two websites stack up and discover which areas offer the clearest opportunities for improvement.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {(busy || jobs.some(Boolean)) && <ComparisonProgress jobs={jobs} results={results} progress={progress} busy={busy}/>}
    </section>
    {results.every(Boolean) && <ComparisonResults left={results[0]} right={results[1]}/>}
  </main>;
}
