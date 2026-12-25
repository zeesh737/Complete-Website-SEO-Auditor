"use client";

import ActionIcon from "./ActionIcon";
import ReportTitle from "./ReportTitle";
import { downloadPdfReport } from "./reportPdf";
import { copyrightHolder, developerEmail, portfolioUrl, copyrightNotice } from "./reportBranding";
import EvidenceData from "./EvidenceData";
import { homepageFaq, publicStructuredData, serializeStructuredData } from "./siteStructuredData";
import SiteNavigation from "./SiteNavigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import AuditWorkspaceHeader from "./AuditWorkspaceHeader";
import HomeComparisonSection from "./HomeComparisonSection";
import HeroParticles from "./DeferredHeroParticles";
const IntelligenceWorkspace = dynamic(() => import("./IntelligenceWorkspace"));
const SectionTaskExport = dynamic(() => import("./IntelligenceWorkspace").then(module => module.SectionTaskExport));
const EvidencePreview = dynamic(() => import("./IntelligenceWorkspace").then(module => module.EvidencePreview));
const cats = [
  "ai_visibility",
  "ai_crawler",
  "ai_discovery",
  "entity",
  "structured_data",
  "brand_authority",
  "technical",
  "performance",
];
const fmt = (v) => (v == null ? "Not Tested" : `${v}/100`);
const pretty = (v) => String(v ?? "—").replaceAll("_", " ");
const scoreCategoryLabel = (category) => pretty(category);
function scoreCategoryValue(audit, category) {
  if (category !== "performance") return audit.categoryScores?.[category] ?? null;
  const deviceScores = [audit.summary?.pagespeed?.mobile, audit.summary?.pagespeed?.desktop]
    .filter((result) => result?.status === "tested" && Number.isFinite(result.scores?.performance));
  if (!deviceScores.length) return null;
  return Math.round(deviceScores.reduce((sum, result) => sum + result.scores.performance, 0) / deviceScores.length * 10) / 10;
}
const domainOf = (value) => { try { return new URL(value).hostname.toLowerCase(); } catch { return ""; } };

function schemaTypeNames(value, output = []) {
  if (Array.isArray(value)) value.forEach((item) => schemaTypeNames(item, output));
  else if (value && typeof value === "object") {
    const type = value["@type"];
    if (Array.isArray(type)) output.push(...type);
    else if (type) output.push(type);
    if (value["@graph"]) schemaTypeNames(value["@graph"], output);
  }
  return [...new Set(output)];
}
const exportFooterMarkdown = () => `---\n\n${copyrightNotice()}  \nDeveloped by: ${copyrightHolder}  \nE-mail: ${developerEmail}  \nPortfolio: ${portfolioUrl}`;
const copyrightMetadata = () => ({ holder: copyrightHolder, year: new Date().getFullYear(), notice: copyrightNotice(), developerEmail, portfolioUrl });
const severityWeight = { critical: 4, high: 3, medium: 2, low: 1 };
function withoutUnavailableRenderingCheck(ai = {}) {
  const checks = ai.checks || [];
  const visibleChecks = checks.filter((check) => !(check.tested !== true && /important page content is available in raw html/i.test(check.name || "")));
  const removedCount = checks.length - visibleChecks.length;
  const testedChecks = ai.testedChecks ?? visibleChecks.filter((check) => check.tested).length;
  const totalChecks = Math.max(0, (ai.totalChecks ?? checks.length) - removedCount);
  return { ...ai, checks: visibleChecks, testedChecks, totalChecks, coveragePercent: totalChecks ? Math.round((testedChecks / totalChecks) * 100) : 0 };
}
function prioritizedFindings(findings = [], limit = Infinity) {
  return findings.slice().sort((a, b) => (severityWeight[b.severity] || 0) - (severityWeight[a.severity] || 0)).slice(0, limit);
}
function severityMeaning(value) {
  return ({ critical: "Address as soon as possible; this may block an important task or create a serious barrier.", high: "Prioritize this fix; it can significantly affect usability, access, or site quality.", medium: "Plan this improvement after urgent issues; it can still affect some users or signals.", low: "A lower-impact refinement to consider during routine maintenance." })[String(value || "").toLowerCase()] || "Review the evidence and decide whether the issue applies to your page.";
}
function aiScoreExplanation(score, label = "AI visibility") {
  if (score == null) return `${label} was not scored in this audit.`;
  return `${label} is ${score}/100. This is a heuristic based on the signals tested in this audit; it is not an AI citation, ranking, or recommendation prediction.`;
}
function accessibilityScoreExplanation(score, passed, tested) {
  const scoreText = score == null ? "The accessibility score was not available" : `The automated accessibility score is ${score}/100`;
  return `${scoreText}${tested != null ? `, with ${passed ?? 0} of ${tested} tested checks passing` : ""}. Automated checks identify common barriers, but do not prove full WCAG conformance or replace manual keyboard and assistive-technology testing.`;
}
function formatTabSequence(sequence = []) {
  return sequence.map((item) => {
    if (typeof item === "string") return item;
    if (item?.selector) return item.selector;
    if (item?.id) return `#${item.id}`;
    return [item?.role, item?.tag].filter(Boolean).join(" ") || "Focusable element";
  }).join(" → ");
}
function aiReportGuide() {
  return {
    purpose: "This report summarizes observable AI crawler access, discovery, entity, structured data, technical SEO, and PageSpeed signals for the audited website.",
    scoreMeaning: "AI visibility and overall scores are evidence-based heuristics over the checks available to this audit. They do not predict citations or rankings in ChatGPT, Gemini, Claude, Perplexity, or other AI products.",
    howToUse: ["Start with critical and high severity findings, then review medium and low severity improvements.", "Apply each recommendation to the affected page or template. Check code examples before publishing.", "Re-run the audit and compare the new evidence. PageSpeed scores are simulated lab results and can vary between runs."],
  };
}
function accessibilityReportGuide(score, passed, tested) {
  return {
    purpose: "This report records automated accessibility checks for one public page and includes affected elements, evidence, and suggested fixes when available.",
    scoreMeaning: accessibilityScoreExplanation(score, passed, tested),
    howToUse: ["Fix critical and high severity findings first, then work through the remaining findings.", "Use the affected selector and code suggestion to find the relevant component. Adapt examples to your page and design system.", "Re-run the scan, then manually check keyboard navigation and screen-reader behavior. Automated checks cannot verify every WCAG requirement."],
  };
}
function cruxHistoryReportLines(history) {
  if (history?.status !== "tested") return history?.reason ? [`Historical field data: unavailable — ${history.reason}`] : [];
  const lines = [`Source: ${history.source === "url" ? "URL-level" : "origin-level"} Chrome UX Report`, "Weekly collection periods are overlapping 28-day rolling windows; they are not independent weekly samples."];
  for (const [key, metric] of Object.entries(history.metrics || {})) {
    const firstIndex = (metric.p75s || []).findIndex((value) => value != null);
    let lastIndex = -1;
    (metric.p75s || []).forEach((value, index) => { if (value != null) lastIndex = index; });
    if (firstIndex < 0 || lastIndex <= firstIndex) continue;
    const first = Number(metric.p75s[firstIndex]);
    const last = Number(metric.p75s[lastIndex]);
    const change = first === 0 ? null : Math.round(Math.abs((last - first) / first) * 100);
    const direction = last < first ? "improved" : last > first ? "worsened" : "unchanged";
    const periods = history.collectionPeriods || [];
    const from = periods[firstIndex]?.endDate || periods[firstIndex]?.startDate || "earliest period";
    const to = periods[lastIndex]?.endDate || periods[lastIndex]?.startDate || "latest period";
    lines.push(`${metric.label || pretty(key)}: ${formatCruxHistoryValue(key, first)} → ${formatCruxHistoryValue(key, last)}${change == null || !change ? ` (${direction})` : ` (${direction} ${change}%)`} · ${from} to ${to}`);
  }
  return lines.length > 2 ? lines : [...lines, "Not enough historical values were returned to compare periods."];
}
function formatCruxHistoryValue(key, value) {
  if (value == null) return "Not available";
  if (key === "cumulative_layout_shift") return Number(value).toFixed(3);
  if (key === "interaction_to_next_paint") return `${Math.round(Number(value) / 1000)} ms`;
  return formatCruxValue(`${key.toUpperCase()}_MS`, value);
}
function cruxHistoryCategory(key, value) {
  const limits = { largest_contentful_paint: [2500000, 4000000], interaction_to_next_paint: [200000, 500000], cumulative_layout_shift: [0.1, 0.25], first_contentful_paint: [1800000, 3000000], experimental_time_to_first_byte: [800000, 1800000] }[key];
  if (!limits || value == null) return "neutral";
  return Number(value) <= limits[0] ? "good" : Number(value) <= limits[1] ? "warn" : "bad";
}
function CruxHistoryTrend({ history }) {
  const availableMetrics = Object.entries(history?.metrics || {}).filter(([, metric]) => (metric.p75s || []).some((value) => value != null));
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const [selectedId, setSelectedId] = useState(availableMetrics[0]?.[0] || "");
  const selected = availableMetrics.find(([id]) => id === selectedId) || availableMetrics[0];
  if (!history) return null;
  if (history.status !== "tested" || !selected) return <section className="cruxHistoryPanel"><div><p className="eyebrow">CRUX HISTORY</p><h3>Real-user performance trend</h3></div><p>{history.reason || "Google did not return enough historical data for this URL or origin."}</p></section>;
  const [metricKey, metric] = selected;
  const values = (history.collectionPeriods || []).map((period, index) => ({ ...period, index, value: metric.p75s?.[index] == null ? null : Number(metric.p75s[index]) }));
  const valid = values.filter((point) => point.value != null && Number.isFinite(point.value));
  if (!valid.length) return <section className="cruxHistoryPanel"><h3>Real-user performance trend</h3><p>No historical values were returned for this metric.</p></section>;
  if (valid.length < 2) return <section className="cruxHistoryPanel"><h3>Real-user performance trend</h3><p>Only one eligible historical period is available, so there is not enough data to compare a trend yet.</p></section>;
  const first = valid[0], last = valid[valid.length - 1];
  const rawValues = valid.map((point) => point.value);
  const min = Math.min(...rawValues), max = Math.max(...rawValues), span = max - min || Math.max(Math.abs(max) * 0.1, 0.001);
  const width = 840, height = 220, pad = { top: 68, right: 18, bottom: 25, left: 18 };
  const x = (index) => pad.left + (index / Math.max(1, values.length - 1)) * (width - pad.left - pad.right);
  const y = (value) => pad.top + ((max + span * 0.08 - value) / (span * 1.16)) * (height - pad.top - pad.bottom);
  let connected = false;
  const path = values.map((point) => {
    if (point.value == null) { connected = false; return ""; }
    const command = connected ? "L" : "M";
    connected = true;
    return `${command}${x(point.index)},${y(point.value)}`;
  }).filter(Boolean).join(" ");
  const change = first.value === 0 ? null : Math.round(Math.abs((last.value - first.value) / first.value) * 100);
  const direction = last.value < first.value ? "improved" : last.value > first.value ? "worsened" : "stayed level";
  const dateLabel = (period) => period?.endDate || period?.startDate || "Date unavailable";
  const trendTone = cruxHistoryCategory(metricKey, last.value);
  const tooltipPoint = values.find((point) => point.index === hoveredIndex && point.value != null);
  const tooltipMarkup = tooltipPoint ? (() => { const pointX = x(tooltipPoint.index), pointY = y(tooltipPoint.value), tooltipWidth = 190; const tooltipX = Math.max(2, Math.min(width - tooltipWidth - 2, pointX - tooltipWidth / 2)); const anchorX = Math.max(11, Math.min(tooltipWidth - 11, pointX - tooltipX)); const tooltipBelow = pointY < 48; const tooltipY = tooltipBelow ? Math.min(height - 46, pointY + 8) : Math.max(2, pointY - 45); const arrow = tooltipBelow ? `M${anchorX - 7} 7 L${anchorX} 0 L${anchorX + 7} 7 Z` : `M${anchorX - 7} 32 L${anchorX} 39 L${anchorX + 7} 32 Z`; return <g className="cruxTrendTooltip cruxTrendTooltipLayer" transform={`translate(${tooltipX} ${tooltipY})`} aria-hidden="true"><rect x="0" y={tooltipBelow ? 7 : 0} width={tooltipWidth} height="32" rx="8" /><path className="cruxTooltipArrow" d={arrow} /><text className="cruxTooltipLine" x="11" y={tooltipBelow ? 28 : 21}><tspan className="cruxTooltipDate">{dateLabel(tooltipPoint)}</tspan><tspan className="cruxTooltipValue"> · {formatCruxHistoryValue(metricKey, tooltipPoint.value)}</tspan></text></g>; })() : null;
  return <section className="cruxHistoryPanel"><div className="cruxHistoryHeader"><div><p className="eyebrow">CRUX HISTORY</p><h3>Real-user performance trend</h3><p>Weekly points from overlapping 28-day visitor-data windows, covering up to about six months.</p></div><label>Metric<select value={selected[0]} onChange={(event) => setSelectedId(event.target.value)}>{availableMetrics.map(([id, item]) => <option value={id} key={id}>{item.label || pretty(id)}</option>)}</select></label></div><p className="cruxTrendSummary"><b>{metric.label || pretty(metricKey)} {direction}{change ? ` by ${change}%` : ""}</b><span>{formatCruxHistoryValue(metricKey, first.value)} on {dateLabel(first)} <ActionIcon name="right"/> {formatCruxHistoryValue(metricKey, last.value)} on {dateLabel(last)}</span></p><svg focusable="false" className={`cruxTrendChart cruxTrendChartTone-${trendTone}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${metric.label || pretty(metricKey)} trend from ${dateLabel(first)} to ${dateLabel(last)}`} onPointerLeave={() => setHoveredIndex(null)}><line x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom} /><path d={path} />{values.map((point) => { if (point.value == null) return null; const pointX = x(point.index), pointY = y(point.value); return <g key={point.index} className="cruxTrendPoint"><circle cx={pointX} cy={pointY} r="3.5" onPointerEnter={() => setHoveredIndex(point.index)} /></g>; })}{tooltipMarkup}</svg><div className="cruxTrendAxis"><span>{dateLabel(first)}</span><span>{dateLabel(last)}</span></div><p className="cruxHistoryNote">{history.attribution || "Source: Chrome UX Report."} Values are p75 estimates, not exact experiences of individual visitors.</p><details className="cruxHistoryTable"><summary>View historical values ({valid.length})</summary><div className="tableWrap" role="group" aria-label="Historical metric values" tabIndex={0}><table><thead><tr><th>28-day period ending</th><th>{metric.label || pretty(metricKey)} (p75)</th></tr></thead><tbody>{valid.map((point) => <tr key={point.index}><td>{dateLabel(point)}</td><td>{formatCruxHistoryValue(metricKey, point.value)}</td></tr>)}</tbody></table></div></details></section>;
}
function pageSpeedQuickSummary(pageSpeed, crux) {
  const history = cruxHistoryReportLines(crux?.history);
  if (!pageSpeed || !Object.values(pageSpeed).some(Boolean)) {
    const field = directCruxField(crux);
    return field ? `PageSpeed lab results were not saved.\n\nReal-user CrUX data (${field.sourceLevel}): ${pretty(field.overallCategory)}; rolling 28-day data.\n\nCrUX history\n${history.join("\n")}` : `PageSpeed results were not saved for this audit.${history.length ? `\n\nCrUX history\n${history.join("\n")}` : ""}`;
  }
  return Object.entries(pageSpeed).map(([device, result]) => {
    const heading = device === "mobile" ? "### Mobile" : "### Desktop";
    if (!result || result.status !== "tested") {
      const field = directCruxField(crux);
      return `${heading}\n\n${result?.reason || "No result was saved for this device."}${field ? `\nReal-user CrUX data (${field.sourceLevel}): ${pretty(field.overallCategory)}; rolling 28-day data.` : ""}`;
    }
    const scores = Object.entries({ performance: "Performance", accessibility: "Accessibility", "best-practices": "Best Practices", seo: "SEO" }).map(([key, label]) => `${label}: ${result.scores?.[key] == null ? "Not scored" : `${result.scores[key]}/100`}`).join(" · ");
    const metrics = Object.values(result.metrics || {}).map((metric) => `${metric.title || "Metric"}: ${metric.displayValue || "Not available"}`).join(" · ") || "No lab metrics returned.";
    const opportunities = (result.opportunities || []).slice(0, 3).map((item) => `- ${item.title || pretty(item.id)}${item.displayValue ? ` (${item.displayValue})` : ""}${item.description ? ` — ${item.description}` : ""}`).join("\n") || "- No improvement opportunities were returned.";
    const field = result.fieldExperience?.url || result.fieldExperience?.origin || directCruxField(crux);
    const fieldSummary = field ? `Core Web Vitals: ${pretty(field.overallCategory || "not available")}; rolling 28-day real-user data.` : "No eligible real-user Chrome UX Report data was available.";
    return `${heading}\n\n- Scores: ${scores}\n- Lab measurements: ${metrics}\n- Real-user data: ${fieldSummary}\n\n**Main opportunities**\n\n${opportunities}`;
  }).join("\n\n") + (history.length ? `\n\n### Real-user performance trend\n\n${history.map((line) => `- ${line}`).join("\n")}` : "");
}
function formatPdfEvidence(value) {
  if (!value || typeof value !== "object") return value == null ? [] : [`Evidence: ${String(value)}`];
  const entries = Array.isArray(value) ? [["items", value]] : Object.entries(value);
  return entries.map(([key, item]) => {
    const label = pretty(key).replace(/\b\w/g, (letter) => letter.toUpperCase());
    if (Array.isArray(item)) {
      const examples = item.length <= 5 ? item.slice(0, 3).map((entry) => typeof entry === "object" ? entry.url || entry.title || JSON.stringify(entry) : String(entry)) : [];
      return `${label}: ${item.length} item${item.length === 1 ? "" : "s"}${examples.length ? `; examples: ${examples.join("; ")}` : ""}`;
    }
    if (item && typeof item === "object") {
      const details = Object.entries(item).slice(0, 6).map(([childKey, childValue]) => `${pretty(childKey)}: ${Array.isArray(childValue) ? `${childValue.length} items` : String(childValue)}`);
      return `${label}: ${details.join("; ")}`;
    }
    return `${label}: ${String(item)}`;
  });
}
function formatPageSpeedPdfSections(pageSpeed, crux) {
  const historyLines = cruxHistoryReportLines(crux?.history);
  if (!pageSpeed || !Object.values(pageSpeed).some(Boolean)) {
    const field = directCruxField(crux);
    return [{ heading: "PageSpeed highlights", lines: ["PageSpeed results were not saved for this audit."] }, ...(field ? [{ heading: "Real-user Chrome UX Report", lines: [`Source: ${field.source} (${field.sourceLevel})`, `Core Web Vitals: ${pretty(field.overallCategory)}`, ...Object.entries(field.metrics).map(([id, metric]) => `${fieldMetricName(id)}: ${formatCruxValue(id, metric.percentile)} (${pretty(metric.category)})`), "Rolling 28-day data from real Chrome users, measured at p75."] }] : []), ...(historyLines.length ? [{ heading: "Real-user performance trend", lines: historyLines }] : [])];
  }
  const labels = { performance: "Performance", accessibility: "Accessibility", "best-practices": "Best Practices", seo: "SEO" };
  const sections = [{ heading: "PageSpeed highlights", lines: ["Lighthouse scores are simulated lab results and may vary between runs. Field data, when available, reflects real Chrome users over a rolling 28-day period."] }];
  for (const device of ["mobile", "desktop"]) {
    const result = pageSpeed[device];
    const deviceLabel = device === "mobile" ? "Mobile" : "Desktop";
    if (!result || result.status !== "tested") {
      const field = directCruxField(crux);
      sections.push({ heading: `${deviceLabel} results`, lines: [result?.reason || "No result was saved for this device profile.", ...(field ? [`Real-user Chrome UX Report (${field.sourceLevel}): ${pretty(field.overallCategory)}`, ...Object.entries(field.metrics).map(([id, metric]) => `${fieldMetricName(id)}: ${formatCruxValue(id, metric.percentile)} (${pretty(metric.category)})`)] : [])] });
      continue;
    }
    const scoreLines = Object.entries(labels).map(([key, label]) => `${label}: ${result.scores?.[key] == null ? "Not scored" : `${result.scores[key]}/100`}`);
    const metricLines = Object.values(result.metrics || {}).slice(0, 6).map((metric) => `${metric.title || "Metric"}: ${metric.displayValue || "Not available"}`);
    const field = result.fieldExperience?.url || result.fieldExperience?.origin || directCruxField(crux);
    const fieldLines = field
      ? [`Real-user Core Web Vitals: ${pretty(field.overallCategory || "not available")}`, ...Object.entries(field.metrics || {}).slice(0, 5).map(([id, metric]) => `${pretty(id)}: ${formatCruxValue(id, metric.percentile)} (${pretty(metric.category || "unknown")})`)]
      : ["Real-user data: not available for this page or site in Chrome UX Report."];
    const opportunities = (result.opportunities || []).slice(0, 3).map((item) => `${item.title || pretty(item.id)}${item.displayValue ? ` · ${item.displayValue}` : ""}${item.savingsMs ? ` · potential ${Math.round(item.savingsMs)} ms saving` : ""}${item.savingsBytes ? ` · potential ${(item.savingsBytes / 1024).toFixed(0)} KB saving` : ""}`);
    sections.push({ heading: `${deviceLabel} results`, lines: ["Scores", ...scoreLines, "Key measurements", ...(metricLines.length ? metricLines : ["No lab measurements returned."]), "Real-user experience", ...fieldLines, "Main improvement opportunities", ...(opportunities.length ? opportunities : ["No improvement opportunities were returned."]) ] });
    if (result.previewImage) sections.push({ heading: `${deviceLabel} page preview`, lines: ["Preview captured during the Lighthouse run."], imageData: result.previewImage, portrait: device === "mobile" });
  }
  if (historyLines.length) sections.push({ heading: "Real-user performance trend", lines: historyLines });
  return sections;
}
function formatCruxValue(id, value) {
  if (value == null) return "Not available";
  if (id.includes("CUMULATIVE_LAYOUT_SHIFT")) return (Number(value) / 1000).toFixed(3);
  if (id === "INTERACTION_TO_NEXT_PAINT") {
    const milliseconds = Number(value) / 1000;
    return milliseconds > 0 && milliseconds < 1 ? "<1 ms" : `${Math.round(milliseconds)} ms`;
  }
  if (id === "EXPERIMENTAL_TIME_TO_FIRST_BYTE") {
    const milliseconds = Number(value) / 1000;
    return milliseconds >= 1000 ? `${(milliseconds / 1000).toFixed(2)} s` : `${Math.round(milliseconds)} ms`;
  }
  if (id.endsWith("_MS")) return Number(value) >= 1000 ? `${(Number(value) / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
  return String(value);
}
async function call(path, opts = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...opts.headers },
    cache: "no-store",
  });
  const raw = await r.text();
  let d;
  try {
    d = raw ? JSON.parse(raw) : {};
  } catch {
    const error = Error(`The API returned an unreadable response (HTTP ${r.status}). Please retry; if it continues, check the API logs.`);
    error.status = r.status;
    throw error;
  }
  if (!raw.trim()) {
    const error = Error(`The API returned an empty response (HTTP ${r.status}). Please retry; if it continues, check the API logs.`);
    error.status = r.status;
    throw error;
  }
  if (!r.ok) {
    const error = Error(d.error || "API request failed");
    error.status = r.status;
    throw error;
  }
  return d;
}
function Metric({ label, value, detail }) {
  return (
    <section className="card metricCard" aria-label={label}>
      <h3 className="metricLabel">{label}</h3>
      <p className="metric">{value ?? "—"}</p>
      {detail && <small className="muted">{detail}</small>}
    </section>
  );
}
function compactPageSpeedResult(result, crux) {
  if (!result) {
    const field = directCruxField(crux);
    return field ? { status: "not_tested", fieldExperience: { url: field, origin: null } } : null;
  }
  return {
    status: result.status,
    strategy: result.strategy,
    requestedUrl: result.requestedUrl,
    finalUrl: result.finalUrl,
    fetchTime: result.fetchTime,
    lighthouseVersion: result.lighthouseVersion,
    userAgent: result.userAgent,
    fieldExperience: result.fieldExperience?.url || result.fieldExperience?.origin ? result.fieldExperience : (() => { const field = directCruxField(crux); return field ? { url: field, origin: null } : null; })(),
    reason: result.reason || result.error,
    scores: result.scores || {},
    categories: Object.fromEntries(Object.entries(result.categories || {}).map(([key, category]) => [key, {
      score: category.score,
      title: category.title,
      description: category.description,
      auditRefs: (category.auditRefs || []).map((ref) => ({
        id: ref.id,
        weight: ref.weight,
        group: ref.group,
        title: ref.title,
        description: ref.description,
        displayValue: ref.displayValue,
        score: ref.score == null ? null : Math.round(ref.score <= 1 ? ref.score * 100 : ref.score),
        scoreDisplayMode: ref.scoreDisplayMode,
      })),
    }])),
    metrics: result.metrics || {},
    previewImage: result.previewImage || null,
    opportunities: (result.opportunities || []).map((item) => ({
      id: item.id, title: item.title, description: item.description, displayValue: item.displayValue,
      score: item.score, savingsMs: item.savingsMs, savingsBytes: item.savingsBytes,
      items: item.items || [],
    })),
    diagnostics: result.diagnostics || [],
  };
}
function compactReport(report) {
  const accessibility = report.type === "accessibility";
  const issues = accessibility ? (report.findings || []) : (report.issues || []);
  return {
    version: 1,
    type: report.type,
    copyright: copyrightMetadata(),
    websiteUrl: report.websiteUrl || report.finalUrl || report.requestedUrl,
    completedAt: report.completedAt || report.createdAt || report.startedAt || new Date().toISOString(),
    scores: accessibility ? { accessibility: report.score } : { overall: report.overallScore, aiVisibility: report.aiVisibilityScore ?? report.summary?.aiVisibilityScore },
    reportGuide: accessibility ? accessibilityReportGuide(report.score, report.passedChecks, report.testedChecks) : aiReportGuide(),
    passedChecks: accessibility ? report.passedChecks : undefined,
    testedChecks: accessibility ? report.testedChecks : undefined,
    categories: report.categoryScores || {},
    pageSpeed: accessibility ? null : Object.fromEntries(["mobile", "desktop"].map((device) => [device, compactPageSpeedResult(report.summary?.pagespeed?.[device], report.summary?.crux)])),
    cruxHistory: accessibility ? null : report.summary?.crux?.history || null,
    aiChecks: accessibility ? [] : withoutUnavailableRenderingCheck(report.summary?.aiVisibility || {}).checks || [],
    aiCrawlerPolicies: accessibility ? [] : report.summary?.aiCrawlers || [],
    aiResources: accessibility ? [] : report.summary?.aiResources || [],
    robots: accessibility ? null : report.summary?.robots || null,
    sitemaps: accessibility ? null : report.summary?.sitemaps || null,
    schemas: accessibility ? null : report.summary?.schemas || null,
    technicalSeo: accessibility ? null : report.summary?.technicalSeo || null,
    contentEntity: accessibility ? null : report.summary?.contentEntity || null,
    externalMentions: accessibility ? null : report.summary?.externalMentions || null,
    crawl: accessibility ? null : report.summary?.crawl || null,
    accessibilityEngine: accessibility ? report.engine : undefined,
    accessibilityStrategy: accessibility ? report.strategy : undefined,
    accessibilityHeadless: accessibility ? report.headless || null : undefined,
    accessibilityChecks: accessibility ? report.checks || [] : undefined,
    userNeeds: accessibility ? report.userNeeds || null : undefined,
    accessibilityLens: accessibility ? null : report.summary?.accessibility || null,
    renderingCheck: accessibility ? null : (() => {
      const check = report.summary?.renderingDiff;
      if (!check || check.status !== "tested") return null;
      return {
        status: check.status,
        rawHtml: { wordCount: check.rawHtml?.wordCount, internalLinkCount: check.rawHtml?.internalLinkCount },
        renderedDom: { wordCount: check.renderedDom?.wordCount, internalLinkCount: check.renderedDom?.internalLinkCount },
        differences: { wordCount: check.differences?.wordCount, internalLinks: check.differences?.internalLinks },
        heavilyClientRendered: Boolean(check.heavilyClientRendered),
        note: check.note,
      };
    })(),
    pages: (report.pages || []).map((page) => ({ url: page.url, title: page.title, statusCode: page.statusCode || page.fetchStatus, wordCount: page.wordCount, metaDescription: page.metaDescription, canonical: page.canonical, headings: page.headings || { h1: page.h1 }, robots: page.robotsMeta || page.robots, language: page.language, structuredDataTypes: page.structuredDataTypes || schemaTypeNames(page.structuredData || []), internalLinkCount: page.internalLinks?.length ?? page.internalLinkCount ?? 0, hreflang: page.hreflang, pagination: page.pagination })),
    findings: issues.map((item) => ({
      title: item.title || item.id || "Audit finding", severity: item.severity || "medium",
      description: item.description || "", recommendation: item.recommendation || item.codeSuggestion?.note || "",
      status: item.status || "open", urls: item.affectedUrls || [],
      implementationSteps: item.implementationSteps || [], effort: item.effort, impact: item.impact, verification: item.verification,
      code: item.codeSuggestion?.code, language: item.codeSuggestion?.language,
      wcag: item.wcagCriterion ? `WCAG ${item.wcagCriterion.id} · Level ${item.wcagCriterion.level}` : item.wcag,
      id: item.id, category: item.category, evidence: item.evidence, nodes: item.nodes || [], nodeCount: item.nodeCount,
      wcagCriterion: item.wcagCriterion, helpUrl: item.helpUrl, visualReference: item.visualReference,
    })),
    limitations: report.limitations || "Automated audit findings are indicators for review and do not establish complete conformance or guarantee search or AI visibility.",
  };
}
function makeShareUrl(token, type) {
  const path = type === "accessibility" ? "/accessibility-audit" : "/ai-visibility-audit";
  return `${window.location.origin}${path}#client-report=s_${token}`;
}
// Share the same report data used by the audit workspace. Keep account and
// browser identity fields out of the public snapshot.
function sharedReportSnapshot(report) {
  const cleanRecord = (record) => {
    const { ownerId, ownerName, apiToken, auditId, __v, ...content } = record || {};
    return content;
  };
  if (report.type === "accessibility") {
    const keys = ["requestedUrl", "finalUrl", "createdAt", "auditedAt", "status", "score", "passedChecks", "failedChecks", "testedChecks", "strategy", "engine", "reason", "fetchWarning", "headlessNotice", "headless", "limitations", "userNeeds", "checks", "findings"];
    return { version: 2, type: "accessibility", snapshot: Object.fromEntries(keys.filter(key => report[key] !== undefined).map(key => [key, report[key]])) };
  }
  return { version: 2, type: "ai", snapshot: {
    id: "shared-report", status: "completed", websiteUrl: report.websiteUrl,
    startedAt: report.startedAt, completedAt: report.completedAt,
    overallScore: report.overallScore, categoryScores: report.categoryScores,
    summary: report.summary, pages: (report.pages || []).map(cleanRecord),
    issues: (report.issues || []).map(cleanRecord),
  } };
}
// Older links contain a reduced report. Reuse the workspace where the
// available fields allow it, without attempting to fetch private audit data.
function upgradeLegacySharedReport(report) {
  if (report.version !== 1) return report;
  if (report.type === "accessibility") return { version: 2, type: report.type, legacy: true, snapshot: {
    requestedUrl: report.websiteUrl, finalUrl: report.websiteUrl, createdAt: report.completedAt,
    status: "tested", score: report.scores?.accessibility, passedChecks: report.passedChecks,
    testedChecks: report.testedChecks, strategy: report.accessibilityStrategy, engine: report.accessibilityEngine,
    headless: report.accessibilityHeadless, checks: report.accessibilityChecks, userNeeds: report.userNeeds,
    limitations: report.limitations, findings: (report.findings || []).map((finding, index) => ({
      ...finding, id: finding.id || String(index), wcag: finding.wcag,
      codeSuggestion: finding.code ? { code: finding.code, language: finding.language, note: finding.recommendation } : undefined,
    })),
  } };
  const issues = (report.findings || []).map((finding, index) => ({
    ...finding, _id: finding.id || String(index), affectedUrls: finding.urls || [],
    codeExample: finding.code, scoreImpact: finding.scoreImpact,
  }));
  return { version: 2, type: "ai", legacy: true, snapshot: {
    id: "shared-report", status: "completed", websiteUrl: report.websiteUrl, completedAt: report.completedAt,
    overallScore: report.scores?.overall, categoryScores: report.categories || {}, issues,
    pages: (report.pages || []).map(page => ({ ...page, fetchStatus: page.statusCode === 200 ? "success" : "unknown" })),
    summary: {
      aiVisibilityScore: report.scores?.aiVisibility, aiVisibility: { checks: report.aiChecks || [] },
      pagespeed: report.pageSpeed, crux: { history: report.cruxHistory }, robots: report.robots,
      aiCrawlers: report.aiCrawlerPolicies, aiResources: report.aiResources, sitemaps: report.sitemaps,
      schemas: report.schemas, technicalSeo: report.technicalSeo, contentEntity: report.contentEntity,
      externalMentions: report.externalMentions, crawl: report.crawl, accessibility: report.accessibilityLens,
      renderingDiff: report.renderingCheck,
    },
  } };
}
async function createClientReportLink(report) {
  // Clone before removing optional images, leaving the workspace untouched.
  const clientReport = JSON.parse(JSON.stringify(sharedReportSnapshot(report)));
  const encodedSize = () => new Blob([JSON.stringify(clientReport)]).size;
  if (encodedSize() > 7_500_000) {
    function omitImages(value) {
      if (!value || typeof value !== "object") return;
      for (const key of Object.keys(value)) {
        if (key === "previewImage") delete value[key];
        else if ((key === "visualReference" || key === "screenshotRef") && value[key]?.data) {
          delete value[key].data;
          value[key].omittedForShareSize = true;
        } else omitImages(value[key]);
      }
    }
    omitImages(clientReport.snapshot);
  }
  if (encodedSize() > 7_800_000) throw new Error("This report exceeds the secure sharing limit. Download the JSON report to retain every detail.");
  const shared = await call("/api/public-reports", { method: "POST", body: JSON.stringify({ report: clientReport }) });
  return makeShareUrl(shared.token, clientReport.type);
}
function decodeShareToken(token) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const character of token) {
    const value = alphabet.indexOf(character);
    if (value < 0) throw new Error("Invalid report link");
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes)));
}
function ShareReportButton({ report }) {
  const [copied, setCopied] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState("");
  async function copyLink() {
    if (copying) return;
    setCopying(true);
    setCopied(false);
    setError("");
    try {
      const link = await createClientReportLink(report);
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) { setError(err.message || "Could not copy the report link."); }
    finally { setCopying(false); }
  }
  return <span className="shareReportControl"><button type="button" className={`secondaryButton${copying ? " isCopying" : ""}`} disabled={copying} aria-busy={copying} aria-live="polite" title="Anyone with the link can view its included audit data." aria-label={copying ? "Preparing and copying client report link" : "Copy client report link. Anyone with the link can view its included audit data."} onClick={copyLink}>{copying && <span className="copyReportSpinner" aria-hidden="true"/>}{copying ? "Copying report…" : copied ? "Link copied" : "Copy client report link"}</button><small>Anyone with the link can view its included audit data.</small>{error && <span role="alert">{error}</span>}</span>;
}
function ClientReportView({ report }) {
  const accessibility = report.type === "accessibility";
  const scoreRows = accessibility ? [["Accessibility", report.scores?.accessibility]] : [["AI visibility", report.scores?.aiVisibility], ["Overall", report.scores?.overall]];
  const pageIssues = (report.pages || []).map((page) => ({ ...page, findings: (report.findings || []).filter((finding) => (finding.urls || []).some((url) => url === page.url)) }));
  const allFindings = prioritizedFindings(report.findings || []);
  const findings = allFindings.slice(0, 5);
  const scoreMeaning = report.reportGuide?.scoreMeaning || (accessibility
    ? accessibilityScoreExplanation(report.scores?.accessibility, report.passedChecks, report.testedChecks)
    : `${aiScoreExplanation(report.scores?.aiVisibility)} The overall score combines the tested audit categories; untested checks are excluded.`);
  const guideSteps = report.reportGuide?.howToUse || ["Start with critical and high severity findings.", "Apply the suggested change to the affected page or template.", "Re-run and manually check anything automated tools cannot confirm."];
  return (
    <main className="clientReportPage">
      <header className="clientReportHeader"><div><p className="eyebrow">SHARED CLIENT REPORT</p><h1>{accessibility ? "Page accessibility report" : "AI visibility & SEO report"}</h1><p>Findings, context, and practical next steps for your website.</p></div><a href={window.location.pathname}>Open audit tool</a></header>
      <section className="card clientReportIntro"><p className="muted">{report.websiteUrl} · Audited {new Date(report.completedAt).toLocaleString()}</p><div className="clientReportMetrics">{scoreRows.map(([label,value])=><div key={label}><small>{label}</small><b>{value == null ? "Not tested" : `${value}/100`}</b></div>)}<div><small>Findings to review</small><b>{report.findings?.length || 0}</b></div>{!accessibility && <div><small>Pages crawled</small><b>{report.pages?.length || 0}</b></div>}</div></section>
      <section className="card clientReportGuide"><div><p className="eyebrow">HOW TO READ THIS REPORT</p><h2>What the score means</h2><p>{scoreMeaning}</p></div><ol>{guideSteps.map((step,index)=><li key={index}><b>{["Prioritize", "Make the change", "Verify"][index] || `Step ${index + 1}`}</b><span>{step}</span></li>)}</ol></section>
      {!accessibility && <ClientPageSpeedReport data={report.pageSpeed} />}
      {!accessibility && report.cruxHistory && <CruxHistoryTrend history={report.cruxHistory} />}
      {!accessibility && report.renderingCheck?.status === "tested" && <RenderingCheckPanel data={report.renderingCheck} />}
      {!accessibility && <ClientAiSeoDetails report={report} />}
      {!accessibility && report.accessibilityLens && <ClientAccessibilityLensDetails data={report.accessibilityLens} />}
      {accessibility && <ClientAccessibilityDetails report={report} />}
      {accessibility && report.userNeeds?.enabled && <UserNeedsResults data={report.userNeeds} compact />}
       <section className="card clientReportActions"><div className="clientReportSectionHeading"><div><p className="eyebrow">ACTION PLAN</p><h2>Recommended next steps</h2><p>Start with the highest-priority items. Open a finding only when you need its evidence or code example.</p></div><span>{report.findings?.length || 0} finding{report.findings?.length === 1 ? "" : "s"}</span></div>{findings.length ? findings.map((finding,i)=><article className="recommendation clientReportFinding" key={`${finding.title}-${i}`}><div className="rowBetween"><h3>{i+1}. {finding.title}</h3><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div><p>{finding.description || "The audit identified an item to review."}</p><p className="clientReportSeverityMeaning">{severityMeaning(finding.severity)}</p><div className="clientReportFindingMeta"><span>Status: {pretty(finding.status || "open")}</span>{finding.effort && <span>Effort: {pretty(finding.effort)}</span>}{finding.impact && <span>Expected impact: {pretty(finding.impact)}</span>}{finding.wcag && <span>{finding.wcag}</span>}</div>{finding.recommendation && <p><b>Suggested change:</b> {finding.recommendation}</p>}{finding.implementationSteps?.length > 0 && <details className="clientReportCode"><summary>Show steps to fix</summary><ol>{finding.implementationSteps.map((step,index)=><li key={index}>{step}</li>)}</ol></details>}{finding.code && <details className="clientReportCode"><summary>View example code{finding.language ? ` (${finding.language})` : ""}</summary><pre><code>{finding.code}</code></pre></details>}{finding.verification && <details className="clientReportCode"><summary>How to verify the fix</summary><p>{finding.verification}</p></details>}{finding.nodes?.length > 0 && <details className="clientReportCode"><summary>View affected elements ({finding.nodeCount ?? finding.nodes.length})</summary><ul>{finding.nodes.map((node,nodeIndex)=><li key={`${node.selector || "node"}-${nodeIndex}`}><b>{node.selector || "Selector unavailable"}</b>{node.explanation && <p>{node.explanation}</p>}{node.html && <pre><code>{node.html}</code></pre>}</li>)}</ul></details>}{finding.visualReference?.data && <details className="clientReportCode"><summary>View page example</summary><figure className="clientFindingVisual"><img src={`data:${finding.visualReference.mimeType || "image/jpeg"};base64,${finding.visualReference.data}`} alt={`Highlighted affected element: ${finding.visualReference.selector || finding.title}`} /><figcaption>{finding.visualReference.note || "Affected element highlighted in the page preview."}</figcaption></figure></details>}</article>) : <div className="clientReportEmpty"><b>No automated findings were recorded.</b><p>Review the score context and audit scope below; a clean automated scan is not a guarantee that every issue was detected.</p></div>}{allFindings.length > findings.length && <details className="clientReportMoreFindings"><summary>View all {allFindings.length} findings</summary>{allFindings.slice(5).map((finding,i)=><article className="recommendation clientReportFinding" key={`${finding.title}-more-${i}`}><div className="rowBetween"><h3>{i+6}. {finding.title}</h3><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div><p>{finding.description || "The audit identified an item to review."}</p>{finding.recommendation && <p><b>Suggested change:</b> {finding.recommendation}</p>}{finding.implementationSteps?.length > 0 && <details className="clientReportCode"><summary>Show steps to fix</summary><ol>{finding.implementationSteps.map((step,index)=><li key={index}>{step}</li>)}</ol></details>}{finding.code && <details className="clientReportCode"><summary>View example code{finding.language ? ` (${finding.language})` : ""}</summary><pre><code>{finding.code}</code></pre></details>}{finding.verification && <details className="clientReportCode"><summary>How to verify the fix</summary><p>{finding.verification}</p></details>}{finding.nodes?.length > 0 && <details className="clientReportCode"><summary>View affected elements ({finding.nodeCount ?? finding.nodes.length})</summary><ul>{finding.nodes.map((node,nodeIndex)=><li key={`${node.selector || "node"}-${nodeIndex}`}><b>{node.selector || "Selector unavailable"}</b>{node.explanation && <p>{node.explanation}</p>}{node.html && <pre><code>{node.html}</code></pre>}</li>)}</ul></details>}{finding.visualReference?.data && <details className="clientReportCode"><summary>View page example</summary><figure className="clientFindingVisual"><img src={`data:${finding.visualReference.mimeType || "image/jpeg"};base64,${finding.visualReference.data}`} alt={`Highlighted affected element: ${finding.visualReference.selector || finding.title}`} /><figcaption>{finding.visualReference.note || "Affected element highlighted in the page preview."}</figcaption></figure></details>}</article>)}</details>}</section>
      {pageIssues.length > 0 && <section className="card"><div className="clientReportSectionHeading"><div><p className="eyebrow">CRAWL COVERAGE</p><h2>Pages reviewed</h2><p>Pages fetched by the website crawler and any findings associated with them.</p></div><span>{pageIssues.length} page{pageIssues.length === 1 ? "" : "s"}</span></div><div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Page</th><th>HTTP status</th><th>Words</th><th>Page signals</th><th>Findings</th></tr></thead><tbody>{pageIssues.map((page,i)=><tr key={`${page.url}-${i}`}><td><a href={page.url} target="_blank" rel="noreferrer">{page.title || page.url}</a><small>{page.url}</small></td><td>{page.statusCode ?? "—"}</td><td>{page.wordCount ?? "—"}</td><td>{page.metaDescription && <small>Description: {page.metaDescription}</small>}{page.canonical && <small>Canonical: {page.canonical}</small>}{page.language && <small>Language: {page.language}</small>}{page.structuredDataTypes?.length > 0 && <small>Structured data: {page.structuredDataTypes.join(", ")}</small>}{page.hreflang?.length > 0 && <small>Language alternates: {page.hreflang.length}</small>}</td><td>{page.findings.length ? page.findings.map((f)=>f.title).join(" · ") : "No page-specific findings recorded"}</td></tr>)}</tbody></table></div></section>}
      <section className="clientReportLimitations"><b>Scope and limitations</b><p>{report.limitations}</p><p>This report reflects the pages and checks available when the audit ran. Re-test after making changes; consider manual review for accessibility and real-user performance.</p></section><footer className="clientReportFooter"><span>{report.copyright?.notice || copyrightNotice()} · Developed by {copyrightHolder}</span><a href={`mailto:${developerEmail}`}>E-mail · {developerEmail}</a><a href={portfolioUrl} target="_blank" rel="noopener noreferrer">Portfolio · {portfolioUrl}</a></footer>
    </main>
  );
}
function ClientAccessibilityLensDetails({ data }) {
  const findings = data.findings || [];
  return <section className="card clientAuditEvidence">
    <div className="clientReportSectionHeading"><div><p className="eyebrow">ACCESSIBILITY CHECKS</p><h2>Accessibility findings</h2><p>These results are included because Accessibility Buddy checks were enabled for this audit. Automated checks are useful signals, not a guarantee of full accessibility.</p></div><span>{data.score == null ? "Not scored" : `${data.score}/100`}</span></div>
    <div className="clientAuditSummaryGrid"><article><small>Checks tested</small><b>{data.testedChecks ?? 0}</b></article><article><small>Checks passed</small><b>{data.passedChecks ?? 0}</b></article><article><small>Findings to review</small><b>{findings.length}</b></article></div>
    <p>Automated check, not a guarantee. Some problems can only be found by people using the site.</p>
    {findings.length ? <div className="clientPageSpeedDetailList">{findings.map((finding, index) => {
      const suggestion = finding.fixSuggestion || finding.codeSuggestion;
      return <article key={finding.id || `${finding.title}-${index}`}>
        <div className="rowBetween"><b>{finding.title || "Accessibility finding"}</b><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div>
        <p>{finding.message || finding.description}</p>
        <p className="clientReportFindingMeta">{finding.pageUrl || "Page not recorded"}{finding.elementSelector ? ` · ${finding.elementSelector}` : ""}{finding.wcagCriterion ? ` · WCAG ${finding.wcagCriterion.id}, Level ${finding.wcagCriterion.level}` : ""}</p>
        {finding.evidence?.explanation && <p><b>Evidence:</b> {finding.evidence.explanation}</p>}
        {finding.nodes?.length > 0 && <details className="clientReportCode"><summary>View affected elements ({finding.nodeCount ?? finding.nodes.length})</summary><ul>{finding.nodes.map((node, nodeIndex) => <li key={`${node.selector || "element"}-${nodeIndex}`}><b>{node.selector || "Selector unavailable"}</b>{node.explanation && <p>{node.explanation}</p>}{node.html && <pre><code>{node.html}</code></pre>}</li>)}</ul></details>}
        {finding.visualReference?.data && <details className="clientReportCode"><summary>View highlighted page example</summary><VisualReference reference={finding.visualReference} title={finding.title || "Accessibility finding"}/></details>}
        {suggestion && <details className="clientReportCode"><summary>View suggested fix</summary><p>{suggestion.note || "Adapt this example to the affected page."}</p>{suggestion.code && <pre><code>{suggestion.code}</code></pre>}</details>}
      </article>;
    })}</div> : <p>No major problems found in what we could test.</p>}
    {data.notTested?.length > 0 && <details className="clientPageSpeedDetails"><summary>What we could not test <span>{data.notTested.length}</span></summary><ul>{data.notTested.map((item) => <li key={item}>{item}</li>)}</ul></details>}
  </section>;
}

function ClientAccessibilityDetails({ report }) {
  const checks = report.accessibilityChecks || [];
  const headless = report.accessibilityHeadless;
  return <section className="card clientAuditEvidence"><div className="clientReportSectionHeading"><div><p className="eyebrow">ACCESSIBILITY TEST DETAILS</p><h2>How this page was checked</h2><p>Automated accessibility results from the selected device profile and any rendered-browser checks.</p></div><span>{report.accessibilityStrategy ? pretty(report.accessibilityStrategy) : "Page audit"}</span></div>
    <div className="clientAuditSummaryGrid"><article><small>Audit engine</small><b>{report.accessibilityEngine || "Automated checks"}</b></article><article><small>Checks passed</small><b>{report.passedChecks ?? "—"}</b></article><article><small>Checks tested</small><b>{report.testedChecks ?? "—"}</b></article><article><small>Findings</small><b>{report.findings?.length || 0}</b></article></div>
    {headless && <details className="clientPageSpeedDetails"><summary>Rendered browser, keyboard and viewport checks <span>{(headless.viewportChecks || []).length}</span></summary><p>These are browser-assisted checks for a rendered page. Keyboard focus visibility includes heuristic results and should be confirmed manually.</p><p><b>Browser engine:</b> {headless.engine || "Not available"} · <b>Final page:</b> {headless.finalUrl || report.websiteUrl}</p><p><b>Focusable controls:</b> {headless.keyboard?.focusableCount ?? "Not recorded"} · <b>Modal detected:</b> {headless.keyboard?.modalDetected == null ? "Not recorded" : headless.keyboard.modalDetected ? "Yes" : "No"} · <b>Skip link:</b> {headless.skipLinkDetected == null ? "Not recorded" : headless.skipLinkDetected ? "Detected" : "Not detected"}</p><div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Viewport width</th><th>Horizontal overflow</th></tr></thead><tbody>{(headless.viewportChecks || []).map((item,index)=><tr key={`${item.width}-${index}`}><td>{item.width}px</td><td>{item.overflowPx > 0 ? `${item.overflowPx}px detected` : "None detected"}</td></tr>)}</tbody></table></div>{headless.keyboard?.tabSequence?.length > 0 && <p><b>Sampled keyboard sequence:</b> {formatTabSequence(headless.keyboard.tabSequence)}</p>}</details>}
    <details className="clientPageSpeedDetails"><summary>Automated check results <span>{checks.length}</span></summary><div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Result</th><th>Check</th><th>Details</th></tr></thead><tbody>{checks.map((check,index)=><tr key={`${check.id || check.title}-${index}`}><td>{pretty(check.status || (check.passed ? "passed" : "review"))}</td><td>{check.title || check.id || "Check"}{check.wcagCriterion && <small>WCAG {check.wcagCriterion.id} · Level {check.wcagCriterion.level}</small>}</td><td>{check.description || check.displayValue || "—"}{check.helpUrl && <small><a href={check.helpUrl} target="_blank" rel="noreferrer">Official guidance</a></small>}</td></tr>)}</tbody></table></div></details>
  </section>;
}
function UserNeedsResults({ data, compact = false }) {
  if (!data?.enabled) return null;
  const profileName = (id) => buddyProfiles.find(([key]) => key === id)?.[1] || pretty(id);
  const findingsById = new Map((data.findings || []).map((finding) => [finding.id, finding]));
  return <section className={`card buddyResults ${compact ? "clientAuditEvidence" : ""}`}>
    <div className="sectionHeading"><div><p className="eyebrow">ACCESSIBILITY BY USER NEEDS</p><h2>How this page may work for different people</h2><p className="muted">Based on the needs and task selected for this saved accessibility audit.</p></div><span className="buddyScore">{data.score == null ? "Not enough checks" : `${data.score}/100`}</span></div>
    <p className="muted"><b>Task:</b> {pretty(data.task)} · <b>Needs checked:</b> {(data.profiles || []).map(profileName).join(", ") || "—"}</p>
    <div className="buddyVerdicts">{(data.verdicts || []).map((verdict) => <article className={`buddyVerdict ${verdict.verdict === "Likely blocked" ? "blocked" : verdict.verdict === "May be difficult" ? "difficult" : "works"}`} key={verdict.profile}><div><strong>{profileName(verdict.profile)}</strong><span>{verdict.verdict}</span></div><b>{verdict.easeScore}/100 ease</b><p>{verdict.explanation}</p>{verdict.workarounds?.length > 0 && <p><b>Possible alternative:</b> {verdict.workarounds.join(" ")}</p>}{verdict.findingIds?.length > 0 && <ul>{verdict.findingIds.map((id) => { const finding = findingsById.get(id); return finding ? <li key={id}>{finding.title}: {finding.message}</li> : null; })}</ul>}</article>)}</div>
    {(data.findings || []).length > 0 && <div className="buddyFindings"><h3>Related accessibility findings</h3>{data.findings.map((finding) => <article key={finding.id}><div className="rowBetween"><strong>{finding.title}</strong><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div><p>{finding.message}</p><p className="muted">{finding.pageUrl}{finding.elementSelector && <> · <code>{finding.elementSelector}</code></>}</p>{finding.evidence?.snippet && <details><summary>View evidence</summary><pre>{finding.evidence.snippet}</pre></details>}{finding.fixSuggestion?.code && <details><summary>Suggested fix</summary><p>{finding.fixSuggestion.note}</p><pre>{finding.fixSuggestion.code}</pre></details>}</article>)}</div>}
    {data.notTested?.length > 0 && <details className="buddyNotTested"><summary>What we could not test</summary><ul>{data.notTested.map((item) => <li key={item}>{item}</li>)}</ul></details>}
    <p className="buddyLimit">Automated check, not a guarantee. Some problems can only be found by people using the site.</p>
  </section>;
}
function ClientAiSeoDetails({ report }) {
  const auditArea = (label, data, summary) => <details className="clientPageSpeedDetails" key={label}><summary>{label}<span>{summary}</span></summary><p>{summary}. These results cover only pages and checks available during this audit.</p></details>;
  const evidenceText = (evidence) => formatPdfEvidence(evidence).filter(Boolean).join(" · ");
  const checks = report.aiChecks || [];
  const schemas = report.schemas;
  const technical = report.technicalSeo;
  const crawl = report.crawl;
  const coverage = crawl?.coverage || {};
  const validation = schemas?.propertyValidation || [];
  const schemaRows = Object.entries(schemas?.types || {});
  const checkedTechnical = [technical?.links?.status, technical?.sitemap?.status, technical?.social?.status, technical?.international?.status, technical?.security?.status, technical?.duplicateContent?.status].filter((status) => status === "tested").length;
  return <section className="card clientAuditEvidence"><details className="clientPageSpeedDetails clientAuditEvidenceDetails"><summary>How this site was checked <span>{checks.length} checks · {checkedTechnical} technical areas</span></summary><div className="clientAuditEvidenceContent"><p className="muted">Optional technical details. The JSON download contains the complete machine-readable audit record.</p>
    <div className="clientAuditSummaryGrid"><article><small>Pages attempted</small><b>{coverage.attempted ?? "—"}</b></article><article><small>Pages successfully fetched</small><b>{coverage.pagesFetched ?? report.pages?.length ?? 0}</b></article><article><small>AI checks tested</small><b>{checks.filter((item) => item.tested).length} / {checks.length}</b></article><article><small>Technical areas tested</small><b>{checkedTechnical} / 6</b></article></div>
    <details className="clientPageSpeedDetails"><summary>AI visibility checks <span>{checks.length}</span></summary>{checks.length ? <div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Result</th><th>Check</th><th>Evidence and next step</th></tr></thead><tbody>{checks.map((check,index)=><tr key={`${check.name || check.id}-${index}`}><td>{!check.tested ? "Not tested" : check.passed ? "Pass" : "Review"}</td><td>{check.name || check.id}</td><td>{check.description || ""}{check.recommendation && <small>Suggested action: {check.recommendation}</small>}{check.evidence && <small>{evidenceText(check.evidence)}</small>}</td></tr>)}</tbody></table></div> : <p>No individual AI checks were saved.</p>}</details>
    <details className="clientPageSpeedDetails"><summary>AI crawler and resource access <span>{(report.aiCrawlerPolicies || []).length + (report.aiResources || []).length}</span></summary><h4>Crawler policies</h4><div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Crawler</th><th>Result</th><th>Details</th></tr></thead><tbody>{(report.aiCrawlerPolicies || []).map((bot,index)=><tr key={`${bot.userAgent}-${index}`}><td>{bot.userAgent}</td><td>{bot.status}{bot.allowed == null ? "" : bot.allowed ? " · allowed" : " · disallowed"}</td><td>{bot.reason || bot.path || "Checked against the published robots.txt rules."}</td></tr>)}</tbody></table></div><h4>AI-readable resources</h4><div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Resource</th><th>Result</th><th>Content and quality signals</th></tr></thead><tbody>{(report.aiResources || []).map((item,index)=><tr key={`${item.path}-${index}`}><td>{item.path}</td><td>{item.status}{item.found == null ? "" : item.found ? " · found" : " · missing"}{item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}</td><td>{item.reason || item.error || item.contentType || ""}{item.quality && <small>{item.quality.wordCount} words · {item.quality.headingCount} headings · {item.quality.uniqueLinkCount} unique links · {item.quality.internalLinkCount} internal links</small>}{item.quality?.linkExamples?.length > 0 && <small>Example links: {item.quality.linkExamples.join(", ")}</small>}</td></tr>)}</tbody></table></div>{report.robots && <p><b>robots.txt:</b> {report.robots.status}{report.robots.httpStatus ? ` · HTTP ${report.robots.httpStatus}` : ""}{report.robots.error ? ` · ${report.robots.error}` : ""}</p>}</details>
    {report.robots?.text && <details className="clientPageSpeedDetails"><summary>Published robots.txt rules</summary><pre className="clientEvidenceJson">{report.robots.text}</pre></details>}
    {report.sitemaps && <details className="clientPageSpeedDetails"><summary>Sitemap discovery and listed URLs <span>{report.sitemaps.urls?.length || 0}</span></summary><p>Discovered sitemap files: {report.sitemaps.sitemaps?.length || 0} · Listed URLs: {report.sitemaps.urls?.length || 0}</p><ul>{(report.sitemaps.sitemaps || []).map((item,index)=><li key={`${item.url}-${index}`}>{item.url} · {item.type || "sitemap"} · HTTP {item.httpStatus || "—"} · {item.entries ?? 0} entries</li>)}</ul><details className="clientPageSpeedDetails"><summary>Show sitemap URLs ({report.sitemaps.urls?.length || 0})</summary><ul>{(report.sitemaps.urls || []).map((url,index)=><li key={`${url}-${index}`}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul></details></details>}
    <details className="clientPageSpeedDetails"><summary>Entity signals and independent brand references <span>{report.externalMentions?.results?.length || 0} references</span></summary><p>Entity signals are heuristic observations from crawled page content. External references are results from the configured search provider; they are not a complete web-wide link index.</p>{report.contentEntity && <div className="clientAuditSummaryGrid"><article><small>Pages analyzed</small><b>{report.contentEntity.pagesAnalyzed ?? "—"}</b></article><article><small>Average words per page</small><b>{report.contentEntity.meanWordCount ?? "—"}</b></article><article><small>Brand phrase</small><b>{report.contentEntity.brandToken || "—"}</b></article><article><small>Titles using brand</small><b>{report.contentEntity.titlesContainingBrand ?? "—"}</b></article></div>}{report.externalMentions?.status === "tested" ? <p>Search source: {report.externalMentions.provider || "Configured provider"} · Query: {report.externalMentions.query || "—"} · Results: {report.externalMentions.totalResults ?? report.externalMentions.results?.length ?? 0}</p> : <p>External reference search: {report.externalMentions?.reason || report.externalMentions?.error || "Not tested"}</p>}<div className="clientPageSpeedDetailList">{(report.externalMentions?.results || []).map((item,index)=><article key={`${item.url}-${index}`}><b>{item.title || "External reference"}</b><p><a href={item.url} target="_blank" rel="noreferrer">{item.url}</a></p><p>{item.snippet || "No summary returned."}</p>{item.score != null && <small>Provider relevance: {item.score}</small>}</article>)}</div></details>
    <details className="clientPageSpeedDetails"><summary>Fetched pages and crawl errors <span>{report.crawl?.coverage?.attempted ?? report.crawl?.attemptedUrls ?? 0} attempted · {report.crawl?.errors?.length || 0} errors</span></summary><ul>{(report.pages || []).map((page,index)=><li key={`${page.url}-${index}`}>{page.url} · HTTP {page.statusCode ?? "—"}</li>)}</ul>{report.crawl?.errors?.length > 0 && <ul>{report.crawl.errors.map((error,index)=><li key={`${error.url || "error"}-${index}`}>{error.status || "Could not fetch"} · {error.url || "URL unavailable"}{error.httpStatus ? ` · HTTP ${error.httpStatus}` : ""}</li>)}</ul>}</details>
    <details className="clientPageSpeedDetails"><summary>Structured data and property checks <span>{schemaRows.filter(([,value])=>value.found).length} types · {validation.length} validations</span></summary><p>Schema is detected from the pages that were crawled. Property checks compare fields against this tool’s required and recommended guidance; they are not a Google rich-results validation result.</p><div className="tableWrap" role="group" aria-label="Report data table" tabIndex={0}><table><thead><tr><th>Schema type</th><th>Detected</th><th>Pages</th></tr></thead><tbody>{schemaRows.map(([type,value])=><tr key={type}><td>{type}</td><td>{value.found ? "Found" : "Not found"}</td><td>{value.urls?.length ? value.urls.map((url)=><small key={url}>{url}</small>) : "—"}</td></tr>)}</tbody></table></div>{validation.map((item)=><article className="clientSchemaValidation" key={item.type}><h4>{item.type} properties</h4><p>{item.foundInstances} instances found · {item.completeInstances} with all required properties</p><p><b>Missing required:</b> {item.missingRequired?.join(", ") || "None detected"}</p><p><b>Missing recommended:</b> {item.missingRecommended?.join(", ") || "None detected"}</p>{item.pages?.map((page)=><small key={page.url}>{page.url} · {page.instances} instance(s) · missing required: {page.missingRequired.join(", ") || "none"} · missing recommended: {page.missingRecommended.join(", ") || "none"}</small>)}</article>)}{schemas?.malformedJsonLdUrls?.length > 0 && <p>Malformed JSON-LD found on: {schemas.malformedJsonLdUrls.join(", ")}</p>}</details>
    {technical && <details className="clientPageSpeedDetails"><summary>Technical SEO findings and evidence <span>{checkedTechnical} areas checked</span></summary><p>Automated checks are bounded by the crawl and probe limits shown below. Empty result lists mean no issue was found in the tested sample.</p>{auditArea("Links and redirects", technical.links, `${technical.links?.brokenLinks?.length || 0} broken links · ${technical.links?.redirectChains?.length || 0} redirect issues`)}{auditArea("Sitemap pages", technical.sitemap, `${technical.sitemap?.orphanPages?.length || 0} pages not linked internally`)}{auditArea("Social previews", technical.social, `${(technical.social?.missingOpenGraphTitleUrls?.length || 0) + (technical.social?.missingOpenGraphDescriptionUrls?.length || 0) + (technical.social?.missingTwitterCardUrls?.length || 0)} missing social tags · ${technical.social?.imageProblems?.length || 0} image issues`)}{auditArea("Language and pagination", technical.international, `${(technical.international?.findings?.length || 0) + (technical.international?.paginationFindings?.length || 0)} items to review`)}{auditArea("Site security", technical.security, `${technical.security?.mixedContent?.length || 0} insecure resources · ${technical.security?.pagesChecked || 0} pages checked`)}{auditArea("Duplicate pages and canonical links", technical.duplicateContent, `${technical.duplicateContent?.groups?.length || 0} similar-content groups · ${(technical.canonicalMismatches || []).length} canonical issues`)}</details>}
    {crawl?.errors?.length > 0 && <details className="clientPageSpeedDetails"><summary>URLs the crawler could not fetch <span>{crawl.errors.length}</span></summary><ul>{crawl.errors.map((error,index)=><li key={`${error.url || "error"}-${index}`}>{error.status || "Could not fetch"} · {error.url || "URL unavailable"}{error.httpStatus ? ` · HTTP ${error.httpStatus}` : ""}</li>)}</ul></details>}
  </div></details></section>;
}
function ClientPageSpeedReport({ data }) {
  if (!data || !Object.values(data).some(Boolean)) return null;
  const categories = [["performance", "Performance"], ["accessibility", "Accessibility"], ["best-practices", "Best Practices"], ["seo", "SEO"]];
  const categoryMeaning = { performance: "Loading speed and responsiveness", accessibility: "Automated accessibility checks", "best-practices": "Modern web and security practices", seo: "Search readiness and crawl signals" };
  const grade = (score) => score == null ? "Not scored" : score >= 90 ? "Good" : score >= 50 ? "Needs improvement" : "Poor";
  const metricLabels = { "first-contentful-paint": "First visible content", "largest-contentful-paint": "Main content visible", "speed-index": "Visual loading speed", "total-blocking-time": "Page responsiveness", "cumulative-layout-shift": "Unexpected layout movement", "interaction-to-next-paint": "Response after interaction", "server-response-time": "Server response" };
  const metricHelp = { "first-contentful-paint": "Time until the first text or image appears.", "largest-contentful-paint": "Time until the main content appears.", "speed-index": "How quickly the visible page fills in.", "total-blocking-time": "Time scripts delay interaction while loading.", "cumulative-layout-shift": "How much content moves unexpectedly.", "interaction-to-next-paint": "How quickly the page responds to a visitor.", "server-response-time": "How quickly the server begins responding." };
  return <section className="card clientPageSpeed"><div className="clientPageSpeedIntro"><div><p className="eyebrow">GOOGLE PAGESPEED INSIGHTS</p><h2>Site speed and experience</h2><p>Understand how quickly each version of the page loads, how easy it is to use, and what to improve. Scores are Lighthouse lab tests, so real visitor results can vary.</p></div><span className="clientReportSource">Google Lighthouse</span></div><div className="clientPageSpeedDevices">{["mobile", "desktop"].map((device) => { const result = data[device]; return <article className="clientPageSpeedDevice" key={device}><div className="clientPageSpeedDeviceHeader"><div><p className="clientDeviceEyebrow">{device === "mobile" ? "PHONE & SMALL SCREENS" : "LAPTOP & LARGE SCREENS"}</p><h3>{device === "mobile" ? "Mobile experience" : "Desktop experience"}</h3></div><span className="clientPageSpeedDate">{result?.status === "tested" ? `Tested ${result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "recently"}` : "PageSpeed result"}</span></div>{result?.status !== "tested" ? <div className="clientPageSpeedUnavailable"><b>{result?.status === "not_tested" ? "This profile could not be tested" : "No result was saved for this profile"}</b><p>{result?.reason || "Run a new audit to include this result."}</p></div> : <><p className="clientPageSpeedUrl">Page tested: <a href={result.finalUrl || result.requestedUrl} target="_blank" rel="noreferrer">{result.finalUrl || result.requestedUrl || "URL unavailable"}</a><span>{pretty(result.strategy || device)} · Lighthouse {result.lighthouseVersion || "version unavailable"}</span></p>{result.previewImage && <figure className="clientPageSpeedPreview"><img src={result.previewImage} alt={`Lighthouse ${device} preview of the audited page`} /><figcaption>Page preview captured during this Lighthouse test</figcaption></figure>}<div className="clientPageSpeedScoreLayout"><div className={`clientSpeedGauge ${result.scores?.performance == null ? "neutral" : result.scores.performance >= 90 ? "good" : result.scores.performance >= 50 ? "warn" : "bad"}`} style={{"--score-angle": `${Math.max(0, Math.min(100, Number(result.scores?.performance) || 0)) * 3.6}deg`}}><div><b>{result.scores?.performance ?? "—"}</b><span>Speed score</span></div></div><div className="clientPageSpeedScores">{categories.map(([key,label]) => { const score = result.scores?.[key]; return <div key={key} className={`clientPageSpeedScore ${score == null ? "neutral" : score >= 90 ? "good" : score >= 50 ? "warn" : "bad"}`}><div><span>{label}</span><b>{score == null ? "—" : score}</b></div><small>{grade(score)} · {categoryMeaning[key]}</small></div>; })}</div></div><div className="clientPageSpeedMetrics"><div className="clientSpeedSectionHeading"><h4>What visitors experience</h4><p>Plain-language Lighthouse measurements</p></div><div className="clientMetricGrid">{Object.entries(result.metrics || {}).map(([id,metric]) => <article key={id}><small>{metricLabels[id] || metric.title || pretty(id)}</small><b>{metric.displayValue || "Not available"}</b><p>{metricHelp[id] || metric.description || "Lighthouse measurement for this page."}</p></article>)}</div></div>{(() => { const experience = result.fieldExperience?.url || result.fieldExperience?.origin; return <section className="clientCruxSummary"><div><b>Real-user experience (Chrome UX Report)</b><small>{experience ? `${result.fieldExperience?.url ? "This URL" : "Origin data"} · 28-day field data · 75th percentile` : "Separate from the Lighthouse lab test"}</small></div>{experience ? <><strong>Core Web Vitals: {pretty(experience.overallCategory || "not available")}</strong><div className="clientCruxMetrics">{Object.entries(experience.metrics || {}).map(([id,metric]) => <span key={id}><b>{fieldMetricName(id)}</b><em className={fieldMetricState(metric.category)}>{formatCruxValue(id,metric.percentile)}</em><small>{pretty(metric.category || "not available")}</small></span>)}</div></> : <p>Chrome UX Report does not have enough eligible real-user visits for this page or origin. Lab results remain available above.</p>}</section>; })()}<details className="clientPageSpeedDetails"><summary>Recommended improvements <span>{result.opportunities?.length || 0}</span></summary>{result.opportunities?.length ? <div className="clientPageSpeedDetailList">{result.opportunities.map((item,index) => <article key={`${item.id}-${index}`}><div className="rowBetween"><b>{item.title || pretty(item.id)}</b><span>{item.displayValue || "Review recommended"}</span></div><p>{item.description || "Lighthouse identified a possible improvement."}</p>{(item.savingsMs || item.savingsBytes) && <p className="clientPotentialSavings"><b>Potential savings:</b> {item.savingsMs ? `${(item.savingsMs/1000).toFixed(2)} seconds` : ""}{item.savingsMs && item.savingsBytes ? " · " : ""}{item.savingsBytes ? `${(item.savingsBytes/1024).toFixed(1)} KB` : ""}</p>}{item.items?.length > 0 && <ul>{item.items.map((entry,entryIndex) => <li key={entryIndex}>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.url}</a> : entry.label || "Affected resource"}{entry.wastedBytes ? ` · ${(entry.wastedBytes/1024).toFixed(1)} KB potential savings` : ""}</li>)}</ul>}</article>)}</div> : <p>No improvement opportunities were returned for this profile.</p>}</details><details className="clientPageSpeedDetails"><summary>Category checks <span>{categories.reduce((total,[key])=>total+(result.categories?.[key]?.auditRefs?.length||0),0)}</span></summary><div className="clientPageSpeedCheckGroups">{categories.map(([key,label]) => { const refs = result.categories?.[key]?.auditRefs || []; return refs.length ? <div key={key}><h4>{label}</h4><ul>{refs.map((ref,index) => <li key={`${ref.id}-${index}`}><span>{ref.title || pretty(ref.id)}{ref.displayValue ? ` · ${ref.displayValue}` : ""}{ref.description && <small>{ref.description}</small>}</span><b>{ref.score == null ? "Info" : `${ref.score}/100`}</b></li>)}</ul></div> : null; })}</div><p className="clientPageSpeedHint">Some checks are informational and do not affect a category score.</p></details><details className="clientPageSpeedDetails"><summary>Additional diagnostics <span>{result.diagnostics?.length || 0}</span></summary><div className="clientPageSpeedDetailList">{result.diagnostics?.length ? result.diagnostics.map((item,index) => <article key={`${item.id}-${index}`}><div className="rowBetween"><b>{item.title || pretty(item.id)}</b><span>{item.score == null ? "Informational" : `${item.score}/100 · ${grade(item.score)}`}</span></div>{item.displayValue && <p><b>Result:</b> {item.displayValue}</p>}{item.description && <p>{item.description}</p>}</article>) : <p>No diagnostics were returned for this profile.</p>}</div></details><details className="clientPageSpeedDetails"><summary>Test information</summary><dl><dt>Page tested</dt><dd>{result.finalUrl || result.requestedUrl || "—"}</dd><dt>Device profile</dt><dd>{pretty(result.strategy || device)}</dd><dt>Lighthouse version</dt><dd>{result.lighthouseVersion || "—"}</dd><dt>Test date</dt><dd>{result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "—"}</dd><dt>Test browser</dt><dd>{result.userAgent || "Not provided by PageSpeed"}</dd></dl></details></>}</article>; })}</div></section>;
}

function RenderingCheckPanel({ data }) {
  const tested = data?.status === "tested";
  const heavy = tested && data.heavilyClientRendered;
  const rawWords = data?.rawHtml?.wordCount;
  const renderedWords = data?.renderedDom?.wordCount;
  const rawLinks = data?.rawHtml?.internalLinkCount;
  const renderedLinks = data?.renderedDom?.internalLinkCount;
  const explanation = !tested
    ? "This comparison could not run during this audit. The rest of your results are unaffected, and visitors do not need to enter a separate URL."
    : heavy
      ? "The browser found substantially more text after JavaScript ran. Check that important page information and navigation are available to crawlers without waiting for scripts."
      : "The initial HTML contains a similar amount of text to the rendered page, so the main content appears less dependent on JavaScript.";
  return <section className="card renderingCheckPanel">
    <div className="sectionHeading"><div><p className="eyebrow">AUTOMATIC PAGE CHECK</p><h2>JavaScript rendering</h2><p className="muted">We compare the page’s initial HTML with what appears after its scripts run.</p></div><span className={`status ${!tested ? "warn" : heavy ? "warn" : "good"}`}>{!tested ? "Unavailable" : heavy ? "Review recommended" : "Similar content"}</span></div>
    {tested && <div className="renderingCheckMetrics"><article><small>Text before JavaScript</small><b>{rawWords ?? "—"} words</b></article><article><small>Text after JavaScript</small><b>{renderedWords ?? "—"} words</b></article><article><small>Internal links · before → after</small><b>{rawLinks ?? "—"} → {renderedLinks ?? "—"}</b></article></div>}
    <p className={`renderingCheckExplanation ${!tested ? "unavailable" : heavy ? "review" : ""}`}>{explanation}</p>
    <p className="renderingCheckNote">Counts are estimates from this page only. They do not predict exactly how any individual search engine or AI system will process it.</p>
  </section>;
}
function renderingCheckMarkdown(data) {
  if (!data || data.status !== "tested") return "This automatic comparison could not run for this audit. The other audit results are unaffected, and visitors do not need to enter another URL.";
  const result = data.heavilyClientRendered ? "Review recommended: the browser found substantially more text after JavaScript ran." : "The initial HTML contains a similar amount of text to the rendered page.";
  return `**Result:** ${result}\n\n- Text before JavaScript: ${data.rawHtml?.wordCount ?? "—"} words\n- Text after JavaScript: ${data.renderedDom?.wordCount ?? "—"} words\n- Internal links before / after: ${data.rawHtml?.internalLinkCount ?? "—"} / ${data.renderedDom?.internalLinkCount ?? "—"}\n\nCounts are estimates from this page only and do not predict exactly how any individual search engine or AI system processes it.`;
}
function Status({ value }) {
  const v = String(value || "unknown");
  return (
    <span
      className={`status ${["healthy", "ok", "passed", "pass", "success", "completed"].includes(v.toLowerCase()) ? "good" : ["degraded", "review", "needs_attention", "warning"].includes(v.toLowerCase()) ? "warn" : "bad"}`}
    >
      {v.replaceAll("_", " ")}
    </span>
  );
}

function scoreTone(value) {
  if (value == null) return "neutral";
  if (value >= 90) return "good";
  if (value >= 50) return "warn";
  return "bad";
}
function ScorePill({ value }) {
  return <span className={`scorePill ${scoreTone(value)}`}>{value == null ? "—" : value}</span>;
}
function ScoreTrend({ audits }) {
  const rows = audits.filter((a) => a.overallScore != null || a.aiVisibilityScore != null);
  if (!rows.length) return <div className="trendEmpty">Run completed audits to see score trends for this site.</div>;
  const width = 720, height = 190, pad = { top: 16, right: 16, bottom: 30, left: 34 };
  const x = (i) => rows.length < 2 ? width / 2 : pad.left + (i * (width - pad.left - pad.right)) / (rows.length - 1);
  const y = (value) => pad.top + ((100 - value) / 100) * (height - pad.top - pad.bottom);
  const line = (key) => rows.map((a, i) => a[key] == null ? null : {i, value:a[key]}).filter(Boolean).map((point, index) => `${index ? "L" : "M"}${x(point.i)},${y(point.value)}`).join(" ");
  return <div className="trendChartWrap"><svg focusable="false" className="trendChart" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="trend-chart-title trend-chart-description">
    <title id="trend-chart-title">Audit score trend</title>
    <desc id="trend-chart-description">Line chart showing AI visibility and overall scores for completed audits. The underlying values are also listed in an accessible table.</desc>
    {[0, 25, 50, 75, 100].map((value) => <g key={value}><line x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} className="chartGridline"/><text x={pad.left - 8} y={y(value) + 4} textAnchor="end" className="chartAxisLabel">{value}</text></g>)}
    <path d={line("overallScore")} className="chartLine chartOverall"/><path d={line("aiVisibilityScore")} className="chartLine chartAi"/>
    {rows.map((a, i) => <g key={a.id}><title>{new Date(a.startedAt).toLocaleDateString()} · Overall {a.overallScore ?? "not tested"} · AI {a.aiVisibilityScore ?? "not tested"}</title>{a.overallScore != null && <circle cx={x(i)} cy={y(a.overallScore)} r="4" className="chartDot chartOverallDot"/>}{a.aiVisibilityScore != null && <circle cx={x(i)} cy={y(a.aiVisibilityScore)} r="4" className="chartDot chartAiDot"/>}</g>)}
    {rows.map((a, i) => <text key={`${a.id}-date`} x={x(i)} y={height - 6} textAnchor="middle" className="chartAxisLabel">{new Date(a.startedAt).toLocaleDateString(undefined, {month:"short",day:"numeric"})}</text>)}
  </svg><div className="trendLegend"><span><i className="legendAi" aria-hidden="true"/>AI visibility</span><span><i className="legendOverall" aria-hidden="true"/>Overall</span><small>{rows.length} completed audit{rows.length === 1 ? "" : "s"}</small></div><div className="tableWrap"><table className="visuallyHiddenTable"><caption>Score values used in the audit trend chart</caption><thead><tr><th scope="col">Audit date</th><th scope="col">AI visibility score</th><th scope="col">Overall score</th></tr></thead><tbody>{rows.map((a) => <tr key={`trend-${a.id}`}><th scope="row">{new Date(a.startedAt).toLocaleDateString()}</th><td>{a.aiVisibilityScore ?? "Not tested"}</td><td>{a.overallScore ?? "Not tested"}</td></tr>)}</tbody></table></div></div>;
}
function fieldMetricState(category) {
  const value = String(category || "").toUpperCase();
  return value === "FAST" ? "good" : value === "AVERAGE" ? "warn" : value === "SLOW" ? "bad" : "neutral";
}
function fieldMetricName(id) {
  return ({ LARGEST_CONTENTFUL_PAINT_MS: "Largest Contentful Paint (LCP)", INTERACTION_TO_NEXT_PAINT: "Interaction to Next Paint (INP)", CUMULATIVE_LAYOUT_SHIFT_SCORE: "Cumulative Layout Shift (CLS)", FIRST_CONTENTFUL_PAINT_MS: "First Contentful Paint (FCP)", EXPERIMENTAL_TIME_TO_FIRST_BYTE: "Time to First Byte (TTFB)" })[id] || pretty(id).replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function directCruxField(crux) {
  if (crux?.status !== "tested" || !crux.metrics) return null;
  const definitions = {
    largest_contentful_paint: { id: "LARGEST_CONTENTFUL_PAINT_MS", good: 2500000, poor: 4000000 },
    interaction_to_next_paint: { id: "INTERACTION_TO_NEXT_PAINT", good: 200000, poor: 500000 },
    cumulative_layout_shift: { id: "CUMULATIVE_LAYOUT_SHIFT_SCORE", good: 0.1, poor: 0.25 },
    first_contentful_paint: { id: "FIRST_CONTENTFUL_PAINT_MS", good: 1800000, poor: 3000000 },
    experimental_time_to_first_byte: { id: "EXPERIMENTAL_TIME_TO_FIRST_BYTE", good: 800000, poor: 1800000 },
  };
  const metrics = {};
  for (const [key, definition] of Object.entries(definitions)) {
    const raw = crux.metrics[key]?.p75;
    if (raw == null) continue;
    const value = Number(raw);
    metrics[definition.id] = {
      percentile: key === "cumulative_layout_shift" ? value * 1000 : value,
      category: value <= definition.good ? "FAST" : value <= definition.poor ? "AVERAGE" : "SLOW",
    };
  }
  if (!Object.keys(metrics).length) return null;
  const coreMetrics = ["LARGEST_CONTENTFUL_PAINT_MS", "INTERACTION_TO_NEXT_PAINT", "CUMULATIVE_LAYOUT_SHIFT_SCORE"].map((id) => metrics[id]?.category).filter(Boolean);
  const overallCategory = coreMetrics.length < 3 ? "AVERAGE" : coreMetrics.every((category) => category === "FAST") ? "FAST" : coreMetrics.some((category) => category === "SLOW") ? "SLOW" : "AVERAGE";
  return { overallCategory, metrics, source: "CrUX API", sourceLevel: crux.source === "url" ? "URL-level" : "origin-level", collectionPeriod: crux.collectionPeriod || null };
}
function PageSpeedPanel({ data, crux, shared = false, previousAudit = null }) {
  const [device, setDevice] = useState("mobile");
  const [previewImage, setPreviewImage] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previousAuditData, setPreviousAuditData] = useState(null);
  const [previousAuditLoading, setPreviousAuditLoading] = useState(false);
  const result = data?.[device];
  useEffect(() => {
    setPreviewImage(result?.previewImage || null);
    const url = result?.finalUrl || result?.requestedUrl;
    if (shared || !result || result.status !== "tested" || result.previewImage || !url) return;
    let cancelled = false;
    setPreviewLoading(true);
    call("/api/pagespeed-preview", { method: "POST", body: JSON.stringify({ url, strategy: device }) })
      .then((response) => { if (!cancelled) setPreviewImage(response.previewImage || null); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setPreviewLoading(false); });
    return () => { cancelled = true; };
  }, [shared, device, result?.previewImage, result?.finalUrl, result?.requestedUrl, result?.status]);
  useEffect(() => {
    if (!previousAudit?.id || shared) return;
    let cancelled = false;
    setPreviousAuditLoading(true);
    call(`/api/audits/${previousAudit.id}`).then((report) => { if (!cancelled) setPreviousAuditData(report); }).catch(() => {}).finally(() => { if (!cancelled) setPreviousAuditLoading(false); });
    return () => { cancelled = true; };
  }, [previousAudit?.id, shared]);
  const categories = [["performance", "Performance"], ["accessibility", "Accessibility"], ["best-practices", "Best Practices"], ["seo", "SEO"]];
  const metricLabels = { "first-contentful-paint": "First Contentful Paint", "largest-contentful-paint": "Largest Contentful Paint", "speed-index": "Speed Index", "total-blocking-time": "Total Blocking Time", "cumulative-layout-shift": "Cumulative Layout Shift", "interaction-to-next-paint": "Interaction to Next Paint", "server-response-time": "Server Response Time" };
  const directField = directCruxField(crux);
  if (!data && !directField) return null;
  const field = result?.fieldExperience?.url || result?.fieldExperience?.origin || directField || null;
  const fieldMetricOrder = ["LARGEST_CONTENTFUL_PAINT_MS", "INTERACTION_TO_NEXT_PAINT", "CUMULATIVE_LAYOUT_SHIFT_SCORE", "FIRST_CONTENTFUL_PAINT_MS", "EXPERIMENTAL_TIME_TO_FIRST_BYTE"];
  const fieldMetrics = field ? fieldMetricOrder.filter((id) => field.metrics?.[id]).map((id) => [id, field.metrics[id]]) : [];
  const performance = result?.scores?.performance;
  const deviceScore = (name) => data?.[name]?.scores?.performance;
  const labTimedOut = /timeout|timed out/i.test(String(result?.reason || result?.error || ""));
  if (!result || result.status !== "tested") return (
    <section className="card pageSpeedSection lighthouseReport">
      <div className="psiBrand"><img className="psiBrandMark" src="/pagespeed/favicon_48.png" alt="" aria-hidden="true" /> PageSpeed Insights</div>
      <div className="psiReportBody psiUnavailableBody">
      <div className="psiUnavailableReport"><h2>{labTimedOut ? "Lighthouse lab test timed out" : "PageSpeed results aren’t available yet"}</h2><p>{labTimedOut ? `The simulated lab run did not finish in time.${field ? " Real-user field data is shown below." : " Run another audit to try the lab test again."}` : result?.reason || result?.error || "Run an audit to retrieve mobile and desktop Lighthouse results."}</p></div>
      {field && <section className="psiFieldSection"><div className="psiSectionTitle psiFieldTitle"><span className="psiSectionIcon"><img src="/pagespeed/icon-field.svg" alt="" aria-hidden="true" /></span><div><h3>Discover what your real users are experiencing</h3><p>Chrome UX Report data from real visitors over a rolling 28-day period.</p></div></div><div className="psiFieldCard"><div className="psiFieldAssessment"><b>Core Web Vitals Assessment: <span className={fieldMetricState(field.overallCategory)}>{String(field.overallCategory || "").toUpperCase() === "FAST" ? "Passed" : String(field.overallCategory || "").toUpperCase() === "AVERAGE" ? "Needs improvement" : "Failed"}</span></b><small>{field.source || "Chrome UX Report"} · {field.sourceLevel} · measured at p75.</small></div><div className="psiFieldMetricGrid">{fieldMetricOrder.filter((id) => field.metrics?.[id]).map((id) => <div className="psiFieldMetric" key={id}><div className="psiFieldMetricHead"><span><i className={fieldMetricState(field.metrics[id].category)} />{fieldMetricName(id)}</span><strong className={fieldMetricState(field.metrics[id].category)}>{formatCruxValue(id, field.metrics[id].percentile)}</strong></div><div className="psiThresholdTrack" aria-hidden="true"><i className={fieldMetricState(field.metrics[id].category)} /></div></div>)}</div></div></section>}
      <CruxHistoryTrend history={crux?.history} />
      </div>
    </section>
  );
  return (
    <section className="card pageSpeedSection lighthouseReport">
      <div className="psiBrand"><img className="psiBrandMark" src="/pagespeed/favicon_48.png" alt="" aria-hidden="true" /> PageSpeed Insights <a href="https://developers.google.com/speed/docs/insights/v5/about" target="_blank" rel="noreferrer">About these results</a></div>
      <div className="psiReportHead"><div><p className="eyebrow">LIGHTHOUSE REPORT</p><h2>Report from {result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "this audit"}</h2><a className="psiReportUrl" href={result.finalUrl || result.requestedUrl} target="_blank" rel="noreferrer">{result.finalUrl || result.requestedUrl}</a></div><div className="deviceSwitch" role="group" aria-label="PageSpeed device"><button type="button" aria-pressed={device === "mobile"} className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")}>▯ Mobile</button><button type="button" aria-pressed={device === "desktop"} className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")}>▭ Desktop</button></div></div>
      <div className="psiReportBody">
        <section className="psiDeviceSummary" aria-label="Mobile and desktop lab score comparison"><div><b>Lab score by device</b><small>Current Lighthouse run · simulated conditions</small></div>{["mobile","desktop"].map((name) => { const current = deviceScore(name); const prior = previousAuditData?.summary?.pagespeed?.[name]?.scores?.performance; const delta = Number.isFinite(current) && Number.isFinite(prior) ? current - prior : null; return <div className="psiDeviceSummaryScore" key={name}><span>{pretty(name)}</span><strong>{current == null ? "Not tested" : `${current}/100`}</strong><small>{delta == null ? (previousAuditLoading ? "Loading earlier audit…" : previousAudit ? "Earlier score unavailable" : "No earlier audit") : `${delta > 0 ? "+" : ""}${delta} vs earlier audit`}</small></div>; })}</section>
        <section className="psiFieldSection">
          <div className="psiSectionTitle psiFieldTitle"><span className="psiSectionIcon"><img src="/pagespeed/icon-field.svg" alt="" aria-hidden="true" /></span><div><h3>Discover what your real users are experiencing</h3></div></div>
          {field ? <div className="psiFieldCard"><div className="psiFieldAssessment"><span className={`psiFieldPulse ${fieldMetricState(field.overallCategory)}`} aria-hidden="true"><svg aria-hidden="true" focusable="false" viewBox="0 0 32 20"><path d="M1 10h5l3-7 5 14 4-11 3 6h10" /></svg></span><b>Core Web Vitals Assessment: <span className={fieldMetricState(field.overallCategory)}>{String(field.overallCategory || "").toUpperCase() === "FAST" ? "Passed" : String(field.overallCategory || "").toUpperCase() === "AVERAGE" ? "Needs improvement" : String(field.overallCategory || "").toUpperCase() === "SLOW" ? "Failed" : "Not available"}</span></b><small>Measured at the 75th percentile (p75).</small></div><div className="psiFieldMetricGrid">{fieldMetrics.slice(0, 3).map(([id, metric]) => <div className="psiFieldMetric" key={id}><div className="psiFieldMetricHead"><span><i className={fieldMetricState(metric.category)} />{fieldMetricName(id)}</span><strong className={fieldMetricState(metric.category)}>{formatCruxValue(id, metric.percentile)}</strong></div><div className="psiThresholdTrack" aria-hidden="true"><i className={fieldMetricState(metric.category)} /></div></div>)}</div>{fieldMetrics.length > 3 && <div className="psiFieldOther"><p>OTHER NOTABLE METRICS</p><div className="psiFieldMetricGrid">{fieldMetrics.slice(3).map(([id, metric]) => <div className="psiFieldMetric" key={id}><div className="psiFieldMetricHead"><span><i className={fieldMetricState(metric.category)} />{fieldMetricName(id)}</span><strong className={fieldMetricState(metric.category)}>{formatCruxValue(id, metric.percentile)}</strong></div><div className="psiThresholdTrack" aria-hidden="true"><i className={fieldMetricState(metric.category)} /></div></div>)}</div></div>}<div className="psiFieldFoot"><span><i>▦</i>Latest 28-day period <a href="https://developer.chrome.com/docs/crux" target="_blank" rel="noreferrer">(history)</a></span><span><i>◴</i>Full visit durations</span><span><i>▣</i>Various {device} devices</span><span><i>⌁</i>Various network connections</span><span><i>♧</i>Many samples <a href="https://chromeuxreport.google.com/" target="_blank" rel="noreferrer">(Chrome UX Report)</a></span><span><i>◉</i>All Chrome versions</span></div></div> : <div className="psiFieldEmpty"><b>No real-user field data is available for this page yet.</b><span>Chrome UX Report needs enough eligible visits. The Lighthouse lab test below is still available.</span></div>}
        </section>
        <CruxHistoryTrend history={crux?.history} />
        <div className="psiSectionTitle psiLabTitle"><span className="psiSectionIcon"><img src="/pagespeed/icon-lab.svg" alt="" aria-hidden="true" /></span><div><h3>Diagnose performance issues</h3><p>Controlled Lighthouse lab results for the selected device profile.</p></div><span className="psiLabTag">LAB TEST · {device.toUpperCase()}</span></div>
        <section className="psiLabReport">
          <div className="psiScoreStrip">{categories.map(([key, label]) => { const value = result.scores?.[key]; return <div key={key} className="psiMiniScore"><div className={`psiMiniGauge ${scoreTone(value)}`} style={{ "--score-angle": `${Math.max(0, Math.min(100, Number(value) || 0)) * 3.6}deg` }}><span>{value ?? "—"}</span></div><b>{label}</b></div>; })}</div>
          <div className="psiPerformanceHero"><div className="psiPerformanceScore"><div className={`psiLargeGauge ${scoreTone(performance)}`} style={{ "--score-angle": `${Math.max(0, Math.min(100, Number(performance) || 0)) * 3.6}deg` }}><span>{performance ?? "—"}</span></div><h3>Performance</h3><p>Lab scores are estimates and can vary between runs. A higher score generally means a better experience.</p><div className="psiLegend"><span><i className="bad" />0–49</span><span><i className="warn" />50–89</span><span><i className="good" />90–100</span></div></div><div className={`psiPreviewCard psiPreview${device === "mobile" ? "Mobile" : "Desktop"}`}>{previewImage ? <img className="psiPreviewImage" src={previewImage} alt={`Lighthouse screenshot of ${domainOf(result.finalUrl || result.requestedUrl) || "the audited page"}`} /> : <div className="psiPreviewMissing"><span>{previewLoading ? "CAPTURING PAGE PREVIEW" : "PAGE PREVIEW"}</span><b>{previewLoading ? "Loading preview…" : "Preview unavailable"}</b>{!previewLoading && <a href={result.finalUrl || result.requestedUrl} target="_blank" rel="noreferrer">Open audited page ↗</a>}</div>}</div></div>
          <div className="psiLabMeta"><span>◷ Captured {result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "during this audit"}</span><span>▣ {device === "mobile" ? "Emulated mobile" : "Desktop"} with Lighthouse {result.lighthouseVersion || "version unavailable"}</span><span>◉ Single-page lab session</span><span>⌁ Simulated test conditions</span></div>
          <div className="psiSubheading"><div><h3>Performance metrics</h3><p className="muted">Measurements from the simulated page load.</p></div></div>
          <div className="psiMetricRows">{Object.entries(result.metrics || {}).map(([id, metric]) => { const displayValue = metric.displayValue || "Not available"; const longValue = displayValue.length > 16; return <div className={`psiMetricRow tone-${scoreTone(metric.score)}${longValue ? " hasLongValue" : ""}`} key={id}><div><b className="psiMetricHeading"><span aria-hidden="true" className={`psiMetricDot ${scoreTone(metric.score)}`} />{metricLabels[id] || metric.title || pretty(id)}</b><small>{metric.description}</small></div><strong className={scoreTone(metric.score)}>{displayValue}</strong></div>; })}</div>
          <div className="psiLabFootnote">Lab measurements are collected under simulated conditions. Real-user field data, when available above, reflects visitors over a longer period.</div>
          <div className="psiSubheading"><div><h3>Insights</h3><p className="muted">Potential improvements identified by Lighthouse. Savings are estimates, not guarantees.</p></div><span className="countBadge">{result.opportunities?.length || 0} insights</span></div>
          {result.opportunities?.length ? <div className="psiOpportunityList">{result.opportunities.map((item) => <details className="psiOpportunity" key={item.id}><summary><span className={`opportunityMark ${scoreTone(item.score)}`}>{item.score < 0.5 ? "▲" : "▪"}</span><span className="opportunityTitle"><b>{item.title}</b><small>{item.displayValue || "Review recommended"}</small></span><span className="opportunitySavings">{item.savingsMs ? `Save ~${(item.savingsMs / 1000).toFixed(2)} s` : item.savingsBytes ? `Save ~${(item.savingsBytes / 1024).toFixed(0)} KiB` : "Review"}</span><span className="expandMark">⌄</span></summary><div className="opportunityBody"><p>{item.description}</p>{item.items?.length > 0 && <ul>{item.items.map((entry, index) => <li key={index}>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.url}</a> : entry.label || "Affected resource"} {entry.wastedBytes ? `· ${(entry.wastedBytes / 1024).toFixed(1)} KiB potential savings` : ""}</li>)}</ul>}</div></details>)}</div> : <p className="emptyState">No performance insights were flagged for this device profile.</p>}
          <div className="psiSubheading"><div><h3>Category audit details</h3><p className="muted">Open a category to review its individual Lighthouse checks.</p></div></div>
          <div className="psiCategoryAuditGroups">{categories.map(([key,label]) => { const category = result.categories?.[key]; const refs = category?.auditRefs || []; return <details className="psiCategoryAudit" key={key}><summary><span className={`psiCategoryAuditDot ${scoreTone(category?.score)}`} /><b>{label}</b><span>{category?.score == null ? "Not scored" : `${category.score}/100`}</span><small>{refs.length} checks</small><span className="psiCategoryToggle" aria-hidden="true"><span className="psiToggleClosed">View checks</span><span className="psiToggleOpen">Hide checks</span><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="m4 6 4 4 4-4"/></svg></span></summary><p>{category?.description || `Individual ${label.toLowerCase()} checks returned by Lighthouse.`}</p>{refs.length ? <div className="psiCategoryAuditList">{refs.map((ref,index) => <article key={`${ref.id}-${index}`}><span className={`psiAuditStatus ${ref.score == null ? "neutral" : ref.score >= 100 ? "good" : "bad"}`}>{ref.score == null ? "Info" : ref.score >= 100 ? "Pass" : "Review"}</span><div><b>{ref.title || pretty(ref.id)}</b>{ref.displayValue && <strong>{ref.displayValue}</strong>}<small>{ref.description}</small></div></article>)}</div> : <p>No individual checks were returned for this category.</p>}</details>; })}</div>
          <details className="psiDiagnostics"><summary>View all Lighthouse diagnostics ({result.diagnostics?.length || 0})</summary><div className="diagnosticList">{(result.diagnostics || []).map((item) => <div key={item.id}><div><b>{item.title}</b><ScorePill value={item.score}/></div><p>{item.displayValue || item.description}</p></div>)}</div></details>
        </section>
        <p className="psiReportDisclaimer">Scores are based on automated tests and are not guarantees of real-world performance. PageSpeed Insights uses Lighthouse for lab testing and Chrome UX Report (CrUX) for field data when enough real-user data exists.</p>
      </div>
    </section>
  );
}

function TechnicalSeoPanel({ data, crawledPages = [] }) {
  const [selectedPreview, setSelectedPreview] = useState(0);
  if (!data && !crawledPages.length) return null;
  data ||= {};
  const socialPages = data.social?.pages || [];
  const normalizePreviewUrl = (value) => {
    try { const url = new URL(value); url.hash = ""; return url.href.replace(/\/$/, ""); }
    catch { return String(value || "").replace(/\/$/, ""); }
  };
  const socialByUrl = new Map(socialPages.map((page) => [normalizePreviewUrl(page.url), page]));
  const pages = crawledPages.filter((page) => page?.url).map((page) => {
    const social = socialByUrl.get(normalizePreviewUrl(page.url)) || page.social || {};
    const ogImage = social.ogImage || null;
    const twitterImage = social.twitterImage || ogImage;
    return {
      url: page.url,
      title: social.ogTitle || page.title || "",
      description: social.ogDescription || page.metaDescription || "",
      serpTitle: page.title || "",
      serpDescription: page.metaDescription || "",
      image: ogImage,
      siteName: social.ogSiteName || domainOf(page.url),
      ...social,
      url: page.url,
      imageCheck: social.imageCheck || { previewUrl: ogImage },
      twitterImageCheck: social.twitterImageCheck || { previewUrl: twitterImage },
    };
  });
  const previewPages = pages.length ? pages : socialPages;
  const preview = previewPages[Math.min(selectedPreview, Math.max(0, previewPages.length - 1))];
  const details = [
    { title: `Broken links (${data.links?.brokenLinks?.length || 0})`, values: data.links?.brokenLinks || [], render: (item) => <>{item.external ? "External" : "Internal"} · {item.sourceUrl} → <a href={item.url} target="_blank" rel="noreferrer">{item.url}</a> · HTTP {item.httpStatus}</> },
    { title: `Redirect chains (${data.links?.redirects?.length || 0})`, values: data.links?.redirects || [], render: (item) => <>{item.url} · {item.redirectLoop ? "loop" : `${item.redirectChain?.length || 0} hop${item.redirectChain?.length === 1 ? "" : "s"}`}</> },
    { title: `Sitemap orphans (${data.sitemap?.orphanPages?.length || 0})`, values: (data.sitemap?.orphanPages || []).map((url) => ({ url })), render: (item) => item.url },
    { title: `Internationalization findings (${(data.international?.findings?.length || 0) + (data.international?.paginationFindings?.length || 0) + (data.international?.pagesWithoutXDefault?.length || 0)})`, values: [...(data.international?.findings || []), ...(data.international?.paginationFindings || []), ...(data.international?.pagesWithoutXDefault || []).map((url) => ({ type: "missing_x_default", sourceUrl: url }))], render: (item) => `${item.type || item.relation}: ${item.sourceUrl} → ${item.targetUrl || item.href || "review"}` },
    { title: `Unverified language alternates (${data.international?.unverifiedAlternates?.length || 0})`, values: (data.international?.unverifiedAlternates || []).map((url) => ({ url })), render: (item) => item.url },
    { title: `Social image problems (${data.social?.imageProblems?.length || 0})`, values: data.social?.imageProblems || [], render: (item) => `${item.platform}: ${item.url} · ${item.image} · ${item.reason || item.error || "not verified"}` },
    { title: `Missing social tags (${(data.social?.missingOpenGraphTitleUrls?.length || 0) + (data.social?.missingOpenGraphDescriptionUrls?.length || 0) + (data.social?.missingOpenGraphImageUrls?.length || 0) + (data.social?.missingTwitterCardUrls?.length || 0)})`, values: [...(data.social?.missingOpenGraphTitleUrls || []).map((url) => ({ url, tag: "og:title" })), ...(data.social?.missingOpenGraphDescriptionUrls || []).map((url) => ({ url, tag: "og:description" })), ...(data.social?.missingOpenGraphImageUrls || []).map((url) => ({ url, tag: "og:image" })), ...(data.social?.missingTwitterCardUrls || []).map((url) => ({ url, tag: "twitter:card" }))], render: (item) => `${item.tag} missing · ${item.url}` },
    { title: `Security header gaps (${Object.values(data.security?.headers || {}).reduce((sum, header) => sum + (header.missingUrls?.length || 0), 0)})`, values: Object.entries(data.security?.headers || {}).flatMap(([name, header]) => (header.missingUrls || []).map((url) => ({ name, url }))), render: (item) => `${item.name} missing · ${item.url}` },
    { title: `Mixed content assets (${data.security?.mixedContent?.length || 0})`, values: data.security?.mixedContent || [], render: (item) => `${item.pageUrl} → ${item.url}` },
    { title: `TLS certificates (${data.security?.certificateExpiries?.length || 0})`, values: data.security?.certificateExpiries || [], render: (item) => `${item.url} · ${item.daysRemaining} days remaining · expires ${item.expiresAt}` },
    { title: `TLS certificates not inspected (${data.security?.certificatesNotInspected?.length || 0})`, values: (data.security?.certificatesNotInspected || []).map((url) => ({ url })), render: (item) => item.url },
    { title: `Near-duplicate groups (${data.duplicateContent?.groups?.length || 0})`, values: data.duplicateContent?.groups || [], render: (item) => `${Math.round(item.similarity * 100)}% similar · ${item.urls.join(" ↔ ")}` },
    { title: `Structured data consistency (${data.contentConsistency?.findings?.length || 0})`, values: data.contentConsistency?.findings || [], render: (item) => <>{item.field} mismatch · <a href={item.url} target="_blank" rel="noreferrer">{item.url}</a><br/><b>Structured:</b> {item.structuredValue}<br/><b>Page:</b> {item.visibleValue}</> },
    { title: `Canonical issues (${(data.canonicalMismatches?.length || 0) + (data.invalidCanonicalUrls?.length || 0)})`, values: [...(data.canonicalMismatches || []), ...(data.invalidCanonicalUrls || []).map((url) => ({ url, canonical: "Invalid canonical URL" }))], render: (item) => `${item.url} → ${item.canonical}` },
  ];
  return <section className="card technicalSeoPanel">
    <div className="rowBetween"><div><p className="eyebrow">CRAWL INTELLIGENCE</p><h2>Technical SEO & social previews</h2><p className="muted">Link health, sitemap coverage, international annotations, response security, structured data consistency, and duplicate-content signals.</p></div><span className="countBadge">{data.links?.linksChecked || 0} links checked</span></div>
    <div className="grid technicalSeoMetrics">
      <Metric label="Broken links" value={data.links?.brokenLinks?.length ?? "—"} detail={`${data.links?.brokenInternal ?? 0} internal · ${data.links?.brokenExternal ?? 0} external · ${data.links?.linksChecked ?? 0} checked`} />
      <Metric label="Redirect chains" value={data.links?.redirectChains?.length ?? "—"} detail={`${data.links?.redirects?.length ?? 0} links redirect${data.links?.truncated ? " · probe limit reached" : ""}`} />
      <Metric label="Sitemap orphans" value={data.sitemap?.orphanPages?.length ?? "—"} detail={`${data.sitemap?.urls ?? 0} sitemap URLs compared`} />
      <Metric label="Hreflang findings" value={(data.international?.findings?.length ?? 0) + (data.international?.paginationFindings?.length ?? 0)} detail={`${data.international?.pagesWithHreflang ?? 0} pages declare alternates`} />
      <Metric label="Mixed content" value={data.security?.mixedContent?.length ?? "—"} detail={`${data.security?.pagesChecked ?? 0} page responses checked`} />
      <Metric label="Near-duplicate pairs" value={data.duplicateContent?.groups?.length ?? "—"} detail={`${data.duplicateContent?.pagesCompared ?? 0} pages compared`} />
      <Metric label="Content mismatches" value={data.contentConsistency?.findings?.length ?? "—"} detail={`${data.contentConsistency?.fieldsCompared ?? 0} structured values compared`} />
    </div>
    <div className="socialPreviewBlock"><div className="rowBetween"><div><h3>Search & social card preview</h3><p className="muted">Preview uses the crawled page metadata; it is not a live rendering from Google, LinkedIn, or X.</p></div>{previewPages.length > 1 && <label className="socialPreviewSelect"><span>Preview page</span><select aria-label="Choose a page preview" value={selectedPreview} onChange={(event) => setSelectedPreview(Number(event.target.value))}>{previewPages.map((page, index) => <option value={index} key={`${page.url}-${index}`}>{page.url}</option>)}</select></label>}</div>
      {preview ? <div className="socialPreviewGrid">
        <article className="serpPreview"><small>GOOGLE SEARCH RESULT PREVIEW</small><div className="serpUrl">{preview.url}</div><h4>{preview.serpTitle || "Page title not set"}</h4><p>{preview.serpDescription || "Meta description not set"}</p></article>
        <article className="sharePreview"><small>OPEN GRAPH / LINKEDIN</small>{preview.imageCheck?.previewUrl && <img src={preview.imageCheck.previewUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div><b>{preview.ogTitle || preview.title || "Open Graph title missing"}</b><p>{preview.ogDescription || preview.description || "Open Graph description missing"}</p><small>{preview.siteName}</small></div></article>
        <article className="sharePreview xPreview"><small>X CARD</small>{(preview.twitterImageCheck?.previewUrl || preview.imageCheck?.previewUrl) && <img src={preview.twitterImageCheck?.previewUrl || preview.imageCheck?.previewUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div><b>{preview.twitterTitle || preview.ogTitle || preview.title || "Twitter title missing"}</b><p>{preview.twitterDescription || preview.ogDescription || preview.description || "Twitter description missing"}</p><small>{preview.twitterCard || "twitter:card not set"}</small></div></article>
      </div> : <div className="emptyState">No crawled pages are available for metadata previews.</div>}
    </div>
    <div className="technicalSeoDetails">{details.map((section) => <details key={section.title}><summary>{section.title}</summary>{section.values.length ? <ul>{section.values.slice(0, 30).map((item, index) => <li key={index}>{section.render(item)}</li>)}</ul> : <p className="muted">No issues were recorded for this check.</p>}</details>)}</div>
    <p className="accessibilityLimitations">Automated link, similarity, and content consistency checks are bounded by the crawl and extracted page text. Shared templates, currency formatting, and page layouts can affect comparisons; review each reported value before making changes.</p>
  </section>;
}

function findTypedSchema(value, type, found = []) {
  if (Array.isArray(value)) value.forEach((item) => findTypedSchema(item, type, found));
  else if (value && typeof value === "object") {
    const types = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
    if (types.some((item) => typeof item === "string" && item.split("/").pop() === type)) found.push(value);
    Object.values(value).forEach((item) => { if (item && typeof item === "object") findTypedSchema(item, type, found); });
  }
  return found;
}

function makeSchemaDraft(type, audit, pages) {
  const siteUrl = audit?.websiteUrl || pages[0]?.url || "";
  const hostname = domainOf(siteUrl).replace(/^www\./, "");
  const home = pages.find((page) => { try { return new URL(page.url).pathname === "/"; } catch { return false; } }) || pages[0] || {};
  const siteName = (home.title || "").split(/\s+[|·—–-]\s+/)[0].trim() || hostname || "Your organization";
  const homeDescription = home.metaDescription || "";
  const productPage = pages.find((page) => /product|shop|item/i.test(page.url)) || home;
  const articlePage = pages.find((page) => /article|blog|news|guide/i.test(page.url) || findTypedSchema(page.structuredData, "Article").length) || home;
  const rawArticle = articlePage.structuredData?.flatMap((item) => findTypedSchema(item, "Article"))[0] || {};
  const titleFor = (page) => page.headings?.h1?.[0] || page.title || new URL(page.url).pathname.split("/").filter(Boolean).pop() || "Home";
  let schema;
  if (type === "Organization") schema = { "@context": "https://schema.org", "@type": type, name: siteName, url: siteUrl, ...(homeDescription ? { description: homeDescription } : {}) };
  else if (type === "WebSite") schema = { "@context": "https://schema.org", "@type": type, name: siteName, url: siteUrl, ...(homeDescription ? { description: homeDescription } : {}) };
  else if (type === "Product") schema = { "@context": "https://schema.org", "@type": type, name: titleFor(productPage), url: productPage.url, ...(productPage.metaDescription ? { description: productPage.metaDescription } : {}), ...(productPage.social?.ogImage ? { image: productPage.social.ogImage } : {}) };
  else if (type === "Article") schema = { "@context": "https://schema.org", "@type": type, headline: rawArticle.headline || titleFor(articlePage), url: articlePage.url, ...(rawArticle.author ? { author: rawArticle.author } : {}), ...(rawArticle.datePublished ? { datePublished: rawArticle.datePublished } : {}), ...(rawArticle.image ? { image: rawArticle.image } : {}), ...(articlePage.metaDescription ? { description: articlePage.metaDescription } : {}) };
  else {
    const crumbs = [{ "@type": "ListItem", position: 1, name: "Home", item: siteUrl }];
    if (productPage.url && productPage.url !== siteUrl) crumbs.push({ "@type": "ListItem", position: 2, name: titleFor(productPage), item: productPage.url });
    schema = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs };
  }
  return JSON.stringify(schema, null, 2);
}

function makeLlmsDraft(audit, pages) {
  const siteUrl = audit?.websiteUrl || pages[0]?.url || "";
  const host = domainOf(siteUrl);
  const home = pages.find((page) => { try { return new URL(page.url).pathname === "/"; } catch { return false; } }) || pages[0] || {};
  const siteName = (home.title || "").split(/\s+[|·—–-]\s+/)[0].trim() || host || "Website";
  const candidates = pages.filter((page) => page.fetchStatus === "success").slice().sort((a, b) => {
    const rank = (page) => /about|product|service|pricing|documentation|support|contact/i.test(page.url) ? 0 : 1;
    return rank(a) - rank(b);
  }).slice(0, 100);
  const links = candidates.map((page) => {
    let canonicalUrl = page.url;
    try { if (page.canonical) canonicalUrl = new URL(page.canonical, page.url).href; } catch {}
    const title = page.headings?.h1?.[0] || page.title || page.url;
    const description = page.metaDescription?.replace(/\s+/g, " ").trim() || "";
    return `- [${title}](${canonicalUrl})${description ? ` — ${description}` : ""}`;
  });
  const coverage = audit?.summary?.crawl?.coverage;
  const siteDescription = home.metaDescription || `Public pages found for ${host || siteName}.`;
  const pageSection = links.length ? `## Pages\n\n${links.join("\n")}` : "## Crawl status\n\nNo public pages were fetched successfully, so a complete page list could not be generated. Re-run the audit after checking the crawl errors.";
  const coverageLine = `Generated from ${candidates.length} successfully crawled page${candidates.length === 1 ? "" : "s"}${coverage?.attempted != null ? ` (${coverage.attempted} URL${coverage.attempted === 1 ? "" : "s"} attempted)` : ""}${coverage?.capReached ? "; the crawl limit was reached" : ""}.`;
  return `# ${siteName}\n\n${siteDescription}\n\n${pageSection}\n\n## Coverage\n\n${coverageLine}`;
}

function AIGeneratorPanel({ audit, pages }) {
  const [draft, setDraft] = useState("");
  const [draftKind, setDraftKind] = useState("");
  const [schemaType, setSchemaType] = useState("Organization");
  const [copied, setCopied] = useState(false);
  useEffect(() => { setDraft(""); setDraftKind(""); setCopied(false); }, [audit?.id]);
  if (!audit || audit.status !== "completed") return null;
  const createLlms = () => { setDraft(makeLlmsDraft(audit, pages)); setDraftKind("llms"); setCopied(false); };
  const createJsonLd = () => { setDraft(makeSchemaDraft(schemaType, audit, pages)); setDraftKind("jsonld"); setCopied(false); };
  const copy = async () => { try { await navigator.clipboard.writeText(draft); setCopied(true); } catch { setCopied(false); } };
  const download = () => {
    const blob = new Blob([draft], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = draftKind === "llms" ? "llms.txt" : `${schemaType.toLowerCase()}-schema.jsonld`;
    anchor.click();
    URL.revokeObjectURL(href);
  };
  return <section className="card aiGeneratorPanel">
    <div className="sectionHeading"><div><p className="eyebrow">READY-TO-EDIT DRAFTS</p><h2>AI discovery & structured data tools</h2><p className="muted">Start with details found during this crawl. Review every draft before publishing.</p></div></div>
    <div className="generatorTools">
      <section className="generatorTool"><div><h3>AI crawler guidance</h3><p>Create an editable <code>llms.txt</code> draft that summarizes useful pages from this crawl.</p></div><button type="button" onClick={createLlms}>Generate llms.txt</button></section>
      <section className="generatorTool"><div><h3>Structured data markup</h3><p>Choose a schema type and create a JSON-LD draft based on the audit.</p></div><div className="generatorSchemaControls"><label>Schema type<select value={schemaType} onChange={(event) => setSchemaType(event.target.value)}>{["Organization", "WebSite", "Product", "Article", "BreadcrumbList"].map((type) => <option key={type}>{type}</option>)}</select></label><button type="button" className="secondaryButton" onClick={createJsonLd}>Generate JSON-LD</button></div></section>
    </div>
    <p className="generatorNote">These are drafts, not verified facts. Confirm organization names, product pricing, availability, article dates and every URL before adding markup to your site.</p>
    {draft && <div className="generatorOutput"><div className="rowBetween"><b>{draftKind === "llms" ? "llms.txt draft" : `${schemaType} JSON-LD draft`}</b><div><button type="button" className="secondaryButton" onClick={copy}>{copied ? "Copied" : "Copy"}</button><button type="button" className="secondaryButton" onClick={download}>Download</button></div></div><textarea aria-label="Editable generated draft" spellCheck={false} value={draft} onChange={(event) => { setDraft(event.target.value); setCopied(false); }}/></div>}
    <details className="schemaValidation"><summary>Structured data property review</summary>
      {(audit.summary?.schemas?.propertyValidation || []).map((item) => <div className="schemaValidationItem" key={item.type}><div className="rowBetween"><b>{item.type}</b><span className={`status ${item.foundInstances ? item.missingRequired.length ? "warn" : "good" : "bad"}`}>{item.foundInstances ? `${item.completeInstances}/${item.foundInstances} complete` : "Not found"}</span></div>{item.foundInstances ? <><p><b>Required fields checked:</b> {item.required.join(", ") || "None"}</p><p><b>Missing required:</b> {item.missingRequired.join(", ") || "None"}</p><p><b>Missing recommended:</b> {item.missingRecommended.join(", ") || "None"}</p></> : <p className="muted">No {item.type} data was detected on the crawled pages.</p>}</div>)}
      <p className="generatorNote">Property checks are practical completeness guidance. Requirements vary by schema type and search feature; they do not establish rich-result eligibility.</p>
    </details>
  </section>;
}

const resultLabel = (status) => ({ passed: "Pass", failed: "Fail", manual_review: "Review", not_tested: "Not tested", not_applicable: "Not applicable" }[status] || "Not tested");

function VisualReference({ reference, title }) {
  if (!reference?.data || !reference.mimeType) return null;
  return <details className="accessibilityVisualReference">
    <summary>See where this issue appears</summary>
    <figure>
      <img src={`data:${reference.mimeType};base64,${reference.data}`} alt={`Page view showing an affected element for: ${title}`} loading="lazy" />
      <figcaption>{reference.note || "The highlighted area is related to this accessibility finding."}</figcaption>
    </figure>
  </details>;
}

const visitorNameStorageKey = "website-audit-visitor-name";
function NamePrompt({ initialName = "", onContinue, onCancel }) {
  const [name, setName] = useState(initialName);
  function submit(event) {
    event.preventDefault();
    const cleanName = name.trim();
    if (cleanName) onContinue(cleanName);
  }
  return <div className="namePromptBackdrop"><section className="namePromptDialog" role="dialog" aria-modal="true" aria-labelledby="visitor-name-title" aria-describedby="visitor-name-description"><span className="namePromptMark" aria-hidden="true">✦</span><p className="eyebrow">BEFORE WE BEGIN</p><h2 id="visitor-name-title">Would love to know your name</h2><p id="visitor-name-description" className="muted">We’ll use it to label your saved audit history on this browser.</p><form onSubmit={submit}><label htmlFor="visitor-name">Your name</label><input id="visitor-name" autoFocus autoComplete="given-name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Enter your name" required/><div className="namePromptActions"><button type="button" className="secondaryButton" onClick={onCancel}>Cancel</button><button type="submit" disabled={!name.trim()}>Continue</button></div></form></section></div>;
}

const buddyProfiles = [
  ["screen_reader", "I use a screen reader"],
  ["keyboard_only", "I can’t use a mouse"],
  ["hard_of_hearing", "I’m deaf or hard of hearing"],
  ["large_text", "I need larger text"],
  ["motion_sensitive", "I’m sensitive to motion or flashing"],
];
const buddyTasks = [["browse", "Browse pages"], ["sign_up", "Sign up"], ["log_in", "Log in"], ["buy", "Buy something"], ["contact", "Contact the site"]];

function AccessibilityAuditPanel({ onViewHistory, sharedResult = null, ownerReport = false }) {
  const [pageUrl, setPageUrl] = useState("");
  const [strategy, setStrategy] = useState("mobile");
  const [includeHeadless, setIncludeHeadless] = useState(true);
  const [includeUserNeeds, setIncludeUserNeeds] = useState(false);
  const [userNeedsProfiles, setUserNeedsProfiles] = useState([]);
  const [userNeedsTask, setUserNeedsTask] = useState("browse");
  const [result, setResult] = useState(sharedResult);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [visitorName, setVisitorName] = useState("");
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  useEffect(() => { try { setVisitorName(window.localStorage.getItem(visitorNameStorageKey) || ""); } catch { /* local storage may be disabled */ } }, []);
  function submitAudit(event) {
    event.preventDefault();
    if (visitorName.trim()) {
      executeAudit(visitorName.trim());
      return;
    }
    setShowNamePrompt(true);
  }
  function continueWithName(name) {
    try { window.localStorage.setItem(visitorNameStorageKey, name); } catch { /* the current run can continue without persistence */ }
    setVisitorName(name);
    setShowNamePrompt(false);
    executeAudit(name);
  }
  async function executeAudit(name) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await call("/api/accessibility", {
        method: "POST",
        body: JSON.stringify({ url: pageUrl, strategy, includeHeadless, ownerName: name, userNeeds: includeUserNeeds ? { profiles: userNeedsProfiles, task: userNeedsTask } : null }),
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function copySuggestion(id, code) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(id);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the code suggestion manually.");
    }
  }

  async function downloadAccessibilityPdf() {
    if (!result) return;
    setError("");
    let clientReportUrl = "";
    try { clientReportUrl = await createClientReportLink({ ...result, type: "accessibility" }); }
    catch (error) { setError(`The PDF will download, but a client report link could not be created: ${error.message}`); }
    const findings = prioritizedFindings(result.findings || []).map((finding) => {
      const criterion = finding.wcagCriterion;
      const lines = [
        `Severity: ${pretty(finding.severity)} | WCAG: ${criterion ? `${criterion.id} ${criterion.principle}, Level ${criterion.level}` : finding.wcag || "Unmapped"}`,
        `Affected elements: ${finding.nodeCount ?? finding.nodes?.length ?? 0}`,
        finding.description,
        ...(finding.nodes || []).flatMap((node) => [
          `Selector: ${node.selector || "Unavailable"}`,
          node.explanation ? `Evidence: ${node.explanation}` : "",
          node.html ? `Element: ${node.html}` : "",
        ]).filter(Boolean),
        finding.codeSuggestion ? `Suggested fix (${finding.codeSuggestion.language}): ${finding.codeSuggestion.note}\n${finding.codeSuggestion.code}` : "",
        finding.helpUrl ? `Guidance: ${finding.helpUrl}` : "",
      ].filter(Boolean);
      return { heading: finding.title || finding.id || "Accessibility finding", lines, imageData: finding.visualReference?.data ? `data:${finding.visualReference.mimeType || "image/jpeg"};base64,${finding.visualReference.data}` : null };
    });
    const checks = (result.checks || []).map((check) => ({
      heading: `${check.title || check.id || "Check"} - ${check.status || (check.passed ? "Passed" : "Reviewed")}`,
      lines: [check.description, check.displayValue, check.helpUrl].filter(Boolean),
    }));
    const host = domainOf(result.finalUrl || result.requestedUrl) || "page";
    const date = new Date(result.createdAt || Date.now()).toISOString().slice(0, 10);
    downloadPdfReport({
      title: "Page Accessibility Audit",
      subtitle: `${result.finalUrl || result.requestedUrl || pageUrl} | ${new Date(result.createdAt || Date.now()).toLocaleString()} | ${result.engine || "Automated accessibility checks"}`,
      filename: `${host}-accessibility-audit-${date}.pdf`,
      clientDetails: [["Client", visitorName || "Website owner"], ["Website", result.finalUrl || result.requestedUrl || pageUrl], ["Domain", host], ["Audit reference", result.id || result._id || "Not available"], ["Audit date", new Date(result.createdAt || Date.now()).toLocaleString()], ["Audit engine", result.engine || "Automated accessibility checks"], ["Device profile", pretty(result.strategy || strategy)], ["Audit status", pretty(result.status || "completed")]],
      scoreValue: result.score,
      scoreLabel: "Accessibility",
      sections: [
        { heading: "Executive summary", lines: [`Status: ${pretty(result.status || "completed")}`, accessibilityScoreExplanation(result.score, result.passedChecks, result.testedChecks), `Findings to review: ${result.failedChecks ?? result.findings?.length ?? 0} | Device profile: ${pretty(result.strategy || strategy)}`, result.reason ? `Audit note: ${result.reason}` : "", result.headlessNotice ? `Rendered checks: ${result.headlessNotice}` : ""] },
        ...(result.userNeeds?.enabled ? [{ heading: "Accessibility by user needs", lines: [`Task: ${pretty(result.userNeeds.task)}`, `Needs checked: ${(result.userNeeds.profiles || []).map((id) => buddyProfiles.find(([key]) => key === id)?.[1] || pretty(id)).join(", ")}`, `Ease score: ${result.userNeeds.score == null ? "Not scored" : `${result.userNeeds.score}/100`}`, ...(result.userNeeds.verdicts || []).map((item) => `${buddyProfiles.find(([key]) => key === item.profile)?.[1] || pretty(item.profile)}: ${item.verdict} · ${item.easeScore}/100 ease. ${item.explanation}${item.workarounds?.length ? ` Possible alternative: ${item.workarounds.join(" ")}` : ""}`), ...(result.userNeeds.notTested || []).map((item) => `Not tested: ${item}`), result.userNeeds.limitations || ""] }] : []),
        ...(result.headless ? [{ heading: "Rendered browser, keyboard and responsive checks", lines: [`Browser engine: ${result.headless.engine || "Not available"}`, `Final URL: ${result.headless.finalUrl || result.finalUrl || result.requestedUrl || "—"}`, `Focusable controls: ${result.headless.keyboard?.focusableCount ?? "Not recorded"}`, `Keyboard tab sample: ${formatTabSequence(result.headless.keyboard?.tabSequence || []) || "Not recorded"}`, `Dialog detected: ${result.headless.keyboard?.modalDetected == null ? "Not recorded" : result.headless.keyboard.modalDetected ? "Yes" : "No"}`, `Skip link detected: ${result.headless.skipLinkDetected == null ? "Not recorded" : result.headless.skipLinkDetected ? "Yes" : "No"}`, ...(result.headless.viewportChecks || []).map((item) => `Viewport ${item.width}px: ${item.overflowPx > 0 ? `${item.overflowPx}px horizontal overflow` : "no horizontal overflow detected"}`)] }] : []),
        { heading: "Recommended starting points", lines: prioritizedFindings(result.findings || [], 5).map((finding, index) => `${index + 1}. ${pretty(finding.severity)} - ${finding.title || finding.id}: ${finding.codeSuggestion?.note || finding.description || "Review the affected elements and apply an appropriate fix."}`).concat(result.findings?.length ? [] : ["No automated findings were recorded. Continue with manual keyboard and assistive-technology review."]) },
        { heading: "How to use this report", lines: ["Start with critical and high severity findings. Use each affected selector to locate the relevant component, then adapt the suggested code to the page.", "Re-run the scan after publishing changes. Also test keyboard navigation and screen-reader behavior; automated checks cannot confirm every WCAG requirement."] },
        ...(result.limitations ? [{ heading: "Scope and limitations", lines: [result.limitations] }] : []),
        { heading: "Accessibility findings", lines: findings.length ? [] : ["No automated findings were recorded."] },
        ...findings,
        ...(checks.length ? [{ heading: "Automated checks", lines: [] }, ...checks] : []),
        { heading: "Complete online report", lines: [clientReportUrl ? "Open the complete interactive accessibility report:" : "A client report link could not be created. Use Copy client report link on the audit page."], linkUrl: clientReportUrl || null, linkText: clientReportUrl ? "Open the complete report online" : null },
      ],
    });
  }

  async function downloadAccessibilityReport(format) {
    if (!result) return;
    setError("");
    let clientReportUrl = "";
    try { clientReportUrl = await createClientReportLink({ ...result, type: "accessibility" }); }
    catch (error) { setError(`The file will download, but a client report link could not be created: ${error.message}`); }
    const report = { reportVersion: 1, generatedAt: new Date().toISOString(), copyright: copyrightMetadata(), reportGuide: accessibilityReportGuide(result.score, result.passedChecks, result.testedChecks), suggestedStartingPoints: prioritizedFindings(result.findings || [], 8).map(({ title, id, severity, description, codeSuggestion, wcagCriterion, helpUrl }) => ({ title: title || id, severity, description, suggestedFix: codeSuggestion?.note, exampleCode: codeSuggestion?.code, wcagCriterion, helpUrl })), audit: result, clientReportUrl: clientReportUrl || undefined };
    const filenameHost = domainOf(result.finalUrl || result.requestedUrl || pageUrl) || "page";
    const filenameDate = new Date(result.createdAt || Date.now()).toISOString().slice(0, 10);
    let contents;
    let mime;
    let extension;
    if (format === "markdown") {
      const findings = prioritizedFindings(result.findings || []).map((finding) => [
        `### ${finding.title || finding.id || "Accessibility finding"}`,
        `- Severity: ${pretty(finding.severity)}`,
        `- WCAG: ${finding.wcagCriterion ? `${finding.wcagCriterion.id} ${finding.wcagCriterion.principle}, Level ${finding.wcagCriterion.level}` : finding.wcag || "Unmapped"}`,
        `- Affected elements: ${finding.nodeCount ?? finding.nodes?.length ?? 0}`,
        finding.description || "",
        ...(finding.nodes || []).flatMap((node) => [`- Selector: \`${node.selector || "Unavailable"}\``, node.explanation ? `  - Evidence: ${node.explanation}` : "", node.html ? `  - Element: \`${node.html}\`` : ""]),
        finding.visualReference ? `**Visual reference:** The attached JSON export includes a screenshot with the affected element highlighted${finding.visualReference.selector ? ` (${finding.visualReference.selector})` : ""}.` : "",
        finding.codeSuggestion ? `**Suggested fix (${finding.codeSuggestion.language}):** ${finding.codeSuggestion.note}\n\n\`\`\`\n${finding.codeSuggestion.code}\n\`\`\`` : "",
        finding.helpUrl ? `Guidance: ${finding.helpUrl}` : "",
      ].filter(Boolean).join("\n")).join("\n\n");
      const checks = (result.checks || []).map((check) => `- ${resultLabel(check.status)}: ${check.title || check.id}${check.wcagCriterion ? ` (WCAG ${check.wcagCriterion.id}, Level ${check.wcagCriterion.level})` : ""}`).join("\n");
      const startingPoints = prioritizedFindings(result.findings || [], 5).map((finding, index) => `${index + 1}. **${finding.title || finding.id}** (${pretty(finding.severity)}): ${finding.codeSuggestion?.note || finding.description || "Review the affected elements and apply an appropriate fix."}`).join("\n") || "No automated findings were recorded. Continue with manual keyboard and screen-reader review.";
      const headlessDetails = result.headless ? [`- Browser engine: ${result.headless.engine || "Not available"}`, `- Final URL: ${result.headless.finalUrl || result.finalUrl || result.requestedUrl || pageUrl}`, `- Focusable controls: ${result.headless.keyboard?.focusableCount ?? "Not recorded"}`, `- Keyboard tab sample: ${formatTabSequence(result.headless.keyboard?.tabSequence || []) || "Not recorded"}`, `- Skip link: ${result.headless.skipLinkDetected == null ? "Not recorded" : result.headless.skipLinkDetected ? "Detected" : "Not detected"}`, ...(result.headless.viewportChecks || []).map((item) => `- Viewport ${item.width}px: ${item.overflowPx > 0 ? `${item.overflowPx}px horizontal overflow` : "no horizontal overflow detected"}`)].join("\n") : "No rendered-browser run was saved for this audit.";
      const userNeedsDetails = result.userNeeds?.enabled ? `## Accessibility by user needs\n\n**Task:** ${pretty(result.userNeeds.task)}  \n**Needs checked:** ${(result.userNeeds.profiles || []).map((id) => buddyProfiles.find(([key]) => key === id)?.[1] || pretty(id)).join(", ")}  \n**Ease score:** ${result.userNeeds.score == null ? "Not scored" : `${result.userNeeds.score}/100`}\n\n${(result.userNeeds.verdicts || []).map((item) => `- **${buddyProfiles.find(([key]) => key === item.profile)?.[1] || pretty(item.profile)}:** ${item.verdict} · ${item.easeScore}/100 ease. ${item.explanation}${item.workarounds?.length ? ` Possible alternative: ${item.workarounds.join(" ")}` : ""}`).join("\n")}\n\n${(result.userNeeds.findings || []).map((item) => `### ${item.title}\n\n${pretty(item.severity)} · ${item.pageUrl}${item.elementSelector ? ` · ${item.elementSelector}` : ""}\n\n${item.message}\n\n${item.fixSuggestion?.note || ""}${item.fixSuggestion?.code ? `\n\n\`\`\`\n${item.fixSuggestion.code}\n\`\`\`` : ""}`).join("\n\n") || "No related findings were recorded."}\n\n**What we could not test:** ${(result.userNeeds.notTested || []).join(" ")}\n\n${result.userNeeds.limitations || ""}` : "";
      contents = `# Page Accessibility Audit\n\n**Page:** ${result.finalUrl || result.requestedUrl || pageUrl}  \n**Completed:** ${new Date(result.createdAt || Date.now()).toLocaleString()}  \n**Engine:** ${result.engine || "Automated accessibility checks"}  \n**Device profile:** ${pretty(result.strategy || strategy)}\n\n## Executive summary\n\n${accessibilityScoreExplanation(result.score, result.passedChecks, result.testedChecks)}\n\n${userNeedsDetails}\n\n## What to do first\n\n${startingPoints}\n\n## Findings and suggested fixes\n\n${findings || "No automated findings were recorded."}\n\n## Automated checks\n\n${checks || "No individual checks were recorded."}\n\n## Rendered browser, keyboard and viewport checks\n\n${headlessDetails}\n\n## How to use this report\n\n1. Start with critical and high severity findings.\n2. Use the affected selector to locate the component; adapt the example code to your page.\n3. Re-run the scan, then manually test keyboard navigation and screen-reader behavior.\n\n## Scope and limitations\n\n${result.limitations || "Automated checks detect only a subset of accessibility issues and do not establish full WCAG conformance."}\n`;
      mime = "text/markdown;charset=utf-8";
      extension = "md";
    } else {
      contents = JSON.stringify(report, null, 2);
      mime = "application/json;charset=utf-8";
      extension = "json";
    }
    if (format === "markdown") {
      contents += clientReportUrl ? `\n\n## Complete online report\n\n**[Open the complete report online](${clientReportUrl})**\n` : "\n\n## Complete online report\n\nA client report link could not be created during export. Use Copy client report link on the audit page.\n";
      contents += `\n${exportFooterMarkdown()}\n`;
    }
    const objectUrl = URL.createObjectURL(new Blob([contents], { type: mime }));
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `${filenameHost}-accessibility-audit-${filenameDate}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return (
    <section className="accessibilityPage">
      {!sharedResult && <section className="card">
        <p className="eyebrow">PAGE-LEVEL WCAG REVIEW</p>
        <h2>Accessibility audit</h2>
        <p className="muted">Enter a public page URL to run rendered Lighthouse accessibility checks and receive affected selectors, evidence, and code examples.</p>
        <form onSubmit={submitAudit}>
          <label className="accessibilityUrlField" htmlFor="accessibility-url">Page URL
            <input id="accessibility-url" type="url" required value={pageUrl} onChange={(event) => setPageUrl(event.target.value)} placeholder="https://yourwebsite.com/page" />
          </label>
          <label className="accessibilityStrategyField" htmlFor="accessibility-strategy">Device profile
            <select id="accessibility-strategy" value={strategy} onChange={(event) => setStrategy(event.target.value)}>
              <option value="mobile">Mobile</option>
              <option value="desktop">Desktop</option>
            </select>
          </label>
          <div className="headlessOptions">
            <label className="headlessToggle" htmlFor="include-rendered-browser-checks">
              <input id="include-rendered-browser-checks" type="checkbox" checked={includeHeadless} onChange={(event) => setIncludeHeadless(event.target.checked)} aria-describedby="headless-check-description" />
              <span className="headlessToggleCopy">
                <span className="headlessTitleRow"><b>Include rendered browser checks</b><span className="optionalPill">Optional</span></span>
                <small id="headless-check-description">Check rendered text contrast, ARIA, keyboard focus, target sizes and responsive layouts. Enhanced contrast and spacing are reported as separate reviews. Requires a configured browser service.</small>
              </span>
            </label>
          </div>
          <div className="headlessOptions userNeedsOptions">
            <label className="headlessToggle" htmlFor="include-user-needs">
              <input id="include-user-needs" type="checkbox" checked={includeUserNeeds} onChange={(event) => setIncludeUserNeeds(event.target.checked)} aria-controls={includeUserNeeds ? "user-needs-options" : undefined} />
              <span className="headlessToggleCopy"><span className="headlessTitleRow"><b>Also check accessibility by user needs</b><span className="optionalPill">Optional</span></span><small>Get plain-language results for selected access needs and a task. These results will be saved with this audit.</small></span>
            </label>
            {includeUserNeeds && <div id="user-needs-options" className="userNeedsControls">
              <fieldset><legend>Which needs should we consider?</legend><div className="buddyProfileGrid">{buddyProfiles.map(([value, label]) => <label className="buddyOption" key={value}><input type="checkbox" checked={userNeedsProfiles.includes(value)} onChange={(event) => setUserNeedsProfiles((current) => event.target.checked ? [...current, value] : current.filter((item) => item !== value))} /><span>{label}</span></label>)}</div></fieldset>
              <label>What do you want to do?<select value={userNeedsTask} onChange={(event) => setUserNeedsTask(event.target.value)}>{buddyTasks.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <p className="muted">Uses the same page URL as this audit. Your selected needs and task are included in its saved report and history.</p>
            </div>}
          </div>
          <button disabled={busy || !pageUrl.trim() || (includeUserNeeds && !userNeedsProfiles.length)}>{busy ? "Checking page…" : "Run accessibility audit"}</button>
        </form>
        {showNamePrompt && <NamePrompt initialName={visitorName} onContinue={continueWithName} onCancel={() => setShowNamePrompt(false)} />}
        {busy && <p className="muted" role="status">Lighthouse can take up to a minute on a cold start. Keep this page open while the check runs.</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>}

      {result && <>
        <section className="auditComplete accessibilityAuditComplete reportSummaryBanner" data-scroll-progress="report">
          <span className="completeMark" aria-hidden="true">✓</span>
          <div><ReportTitle url={result.finalUrl || result.requestedUrl} accessibility/><p className="reportSummaryMeta"><span>{result.finalUrl || result.requestedUrl}</span><span>{new Date(result.createdAt || result.auditedAt || Date.now()).toLocaleString()}</span></p></div>
          <div className="auditActions">
            <button type="button" className="secondaryButton" onClick={downloadAccessibilityPdf}>Export PDF</button>
            <button type="button" className="secondaryButton" onClick={() => downloadAccessibilityReport("markdown")}>Download report</button>
            <button type="button" className="secondaryButton" onClick={() => downloadAccessibilityReport("json")}>Export JSON</button>
            {(!sharedResult || ownerReport) && <ShareReportButton report={{...result,type:"accessibility"}}/>}
            {(!sharedResult || ownerReport) && <button type="button" className={ownerReport ? "secondaryButton ownerHistoryBack" : "secondaryButton"} onClick={onViewHistory}>{ownerReport ? "Back to audit history" : "View history"}</button>}
          </div>
        </section>
        <section className="card accessibilitySummary">
          <div className="sectionHeading"><div><p className="eyebrow">AUTOMATED RESULTS</p><h2>{result.status === "tested" ? "Accessibility results" : "Limited document scan"}</h2><p className="muted">{result.finalUrl || result.requestedUrl} · {result.engine}</p></div>
          {result.score != null && <div className={`psiGauge ${scoreTone(result.score)}`} style={{"--score-angle": `${Math.max(0, Math.min(100, Number(result.score) || 0)) * 3.6}deg`}}><span>{result.score}</span></div>}
          </div>
          <div className="grid">
            <Metric label="Checks passed" value={result.passedChecks ?? 0} detail={`${result.testedChecks ?? 0} checks tested`} />
            <Metric label="Issues found" value={result.failedChecks ?? result.findings?.length ?? 0} detail="Automated findings for this page" />
            <Metric label="Device profile" value={pretty(result.strategy || strategy)} detail={result.engine || "HTML document checks"} />
          </div>
          {result.reason && <p className="warnText">Lighthouse was unavailable: {result.reason}</p>}
          {result.fetchWarning && <p className="warnText">Page fetch note: {result.fetchWarning}</p>}
          {result.headlessNotice && <p className="warnText">{result.headlessNotice}</p>}
          {result.headless && <div className="headlessSummary"><b>Rendered browser checks included</b><span>{result.headless.keyboard?.focusableCount ?? 0} keyboard-focusable controls sampled</span>{result.headless.viewportChecks?.map((viewport) => <span key={viewport.width}>{viewport.width}px: {viewport.overflowPx ? `${viewport.overflowPx}px overflow` : "no overflow"}</span>)}<span>Skip link {result.headless.skipLinkDetected ? "detected (review behavior)" : "not detected"}</span></div>}
          <p className="accessibilityLimitations">{result.limitations}</p>
        </section>

      {result?.userNeeds && <UserNeedsResults data={result.userNeeds} />}

        <section className="card">
          <div className="rowBetween"><div><h2>Accessibility issues and fixes</h2><p className="muted">Review failed checks, affected elements, WCAG references and implementation examples.</p></div><span className="countBadge">{result.findings?.length || 0} findings</span></div>
          {!result.headless && <p className="accessibilityVisualHint" role="status">{result.headlessNotice ? `Visual references are unavailable because rendered browser checks could not run. ${result.headlessNotice}` : "Want screenshots with affected elements highlighted? Enable Include rendered browser checks and run this audit again."}</p>}
          {result.headless && !(result.findings || []).some((finding) => finding.visualReference?.data) && <p className="accessibilityVisualHint" role="status">Rendered checks ran, but the affected elements could not be captured in a screenshot for this report.</p>}
          {result.findings?.length ? result.findings.map((finding) => <article className="recommendation accessibilityFinding" key={finding.id}>
            <div className="rowBetween"><h3>{finding.title}</h3><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div>
            <p>{finding.description}</p>
            <div className="accessibilityMeta"><code>{finding.id}</code>{finding.wcagCriterion && <span>{finding.wcagCriterion.principle} · WCAG {finding.wcagCriterion.id} · Level {finding.wcagCriterion.level}</span>}{finding.wcag && !finding.wcagCriterion && <span>WCAG {finding.wcag}</span>}{finding.nodeCount > 0 && <span>{finding.nodeCount} affected element{finding.nodeCount === 1 ? "" : "s"}</span>}{finding.helpUrl && <a href={finding.helpUrl} target="_blank" rel="noreferrer">Check guidance</a>}</div>
            <VisualReference reference={finding.visualReference} title={finding.title} />
            {finding.helper?.type === "alt-text" && <div className="accessibilityHelper"><b>Alt-text helper · choose by purpose</b><ul>{finding.helper.choices.map((choice) => <li key={choice}>{choice}</li>)}</ul></div>}
            {finding.nodes?.length > 0 && <details className="accessibilityEvidence"><summary>View affected elements</summary><div className="accessibilityNodes">{finding.nodes.map((node, index) => <div key={`${finding.id}-${index}`}><code>{node.selector || "Element selector unavailable"}</code>{node.html && <pre>{node.html}</pre>}{node.explanation && <p>{node.explanation}</p>}</div>)}</div></details>}
            {finding.contrastAlternatives?.length > 0 && <div className="contrastHelper"><b>Accessible color pair ideas</b><p>These sample pairs exceed 4.5:1 for normal text and 3:1 for large text. Recheck against the actual background, overlays and states on your page.</p><div>{finding.contrastAlternatives.map((pair) => <button type="button" className="contrastPair" key={`${pair.foreground}-${pair.background}`} onClick={() => copySuggestion(finding.id, pair.snippet)}><span className="contrastSwatches"><i style={{backgroundColor:pair.foreground}}/><i style={{backgroundColor:pair.background}}/></span><span><b>{pair.foreground} on {pair.background}</b><small>{pair.ratio}:1 contrast · {copied === finding.id ? "CSS copied" : "Copy CSS"}</small></span></button>)}</div></div>}
            {finding.codeSuggestion && <div className="accessibilitySuggestion"><div className="rowBetween"><b>Suggested code ({finding.codeSuggestion.language})</b><button type="button" className="secondaryButton" onClick={() => copySuggestion(finding.id, finding.codeSuggestion.code)}>{copied === finding.id ? "Copied" : "Copy code"}</button></div><p>{finding.codeSuggestion.note}</p><pre><code>{finding.codeSuggestion.code}</code></pre></div>}
          </article>) : <div className="emptyState"><b>No automated issues were found for this page.</b><p>This result covers the checks Lighthouse could run. Review keyboard access, screen-reader output, and key user flows manually before treating the page as conformant.</p></div>}
        </section>
      </>}
    </section>
  );
}

function AccessibilityComparePanel({ audits }) {
  const [olderId, setOlderId] = useState("");
  const [newerId, setNewerId] = useState("");
  const [comparison, setComparison] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const olderMeta = audits.find((audit) => audit.id === olderId);
  const laterOptions = audits.filter((audit) => audit.id !== olderId && (!olderMeta || audit.requestedUrl === olderMeta.requestedUrl));
  async function compare() {
    if (!olderId || !newerId) return;
    setBusy(true); setError(""); setComparison(null);
    try {
      const [older,newer] = await Promise.all([call(`/api/accessibility/history/${olderId}`),call(`/api/accessibility/history/${newerId}`)]);
      if (older.requestedUrl !== newer.requestedUrl) throw new Error("Choose two audits for the same page URL.");
      const key = (finding) => String(finding.id || finding.title || "").toLowerCase();
      const oldKeys = new Set((older.findings || []).map(key)), newKeys = new Set((newer.findings || []).map(key));
      setComparison({older,newer,added:(newer.findings || []).filter((item)=>!oldKeys.has(key(item))),notDetected:(older.findings || []).filter((item)=>!newKeys.has(key(item)))});
    } catch (err) { setError(err.message || "Could not compare these accessibility audits."); }
    finally { setBusy(false); }
  }
  if (audits.length < 2) return null;
  return <section className="card accessibilityCompare"><div><p className="eyebrow">CHECK YOUR PROGRESS</p><h3>Compare page audits</h3><p className="muted">Choose two scans of the same page to see score movement and findings that changed.</p></div><div className="compareControls"><label>Earlier scan<select value={olderId} onChange={(e)=>{setOlderId(e.target.value);setNewerId("");setComparison(null);}}><option value="">Choose a scan</option>{audits.map((item)=><option key={item.id} value={item.id}>{item.requestedUrl} · {new Date(item.createdAt).toLocaleString()}</option>)}</select></label><label>Later scan<select value={newerId} onChange={(e)=>{setNewerId(e.target.value);setComparison(null);}}><option value="">Choose a later scan</option>{laterOptions.map((item)=><option key={item.id} value={item.id}>{item.requestedUrl} · {new Date(item.createdAt).toLocaleString()}</option>)}</select></label><button type="button" onClick={compare} disabled={busy||!olderId||!newerId}>{busy?"Comparing…":"Compare scans"}</button></div>{error&&<p className="error" role="alert">{error}</p>}{comparison&&<div className="comparisonPanel"><h3>What changed</h3><p className="muted">{comparison.older.requestedUrl} · {new Date(comparison.older.createdAt).toLocaleDateString()} → {new Date(comparison.newer.createdAt).toLocaleDateString()}</p><div className="comparisonStats"><div><small>Accessibility score</small><b>{fmt(comparison.older.score)} → {fmt(comparison.newer.score)} <span className="delta">{comparison.older.score != null&&comparison.newer.score!=null?`${comparison.newer.score-comparison.older.score>0?"+":""}${comparison.newer.score-comparison.older.score}`:"—"}</span></b></div><div><small>Issues added</small><b>{comparison.added.length}</b></div><div><small>No longer detected</small><b>{comparison.notDetected.length}</b></div></div><div className="comparisonIssues"><div><b>New findings</b>{comparison.added.length?<ul>{comparison.added.map((item,i)=><li key={`${item.id}-${i}`}>{item.title}</li>)}</ul>:<p className="muted">No new findings.</p>}</div><div><b>Not detected in later scan</b>{comparison.notDetected.length?<ul>{comparison.notDetected.map((item,i)=><li key={`${item.id}-${i}`}>{item.title}</li>)}</ul>:<p className="muted">All earlier findings were detected again or remain open for review.</p>}</div></div><p className="generatorNote">“Not detected” means this automated scan did not report the finding; manually confirm fixes and recheck key user flows.</p></div>}</section>;
}

function AccessibilityHistoryPanel() {
  const [audits, setAudits] = useState([]);
  const [selected, setSelected] = useState(null);
  const [visitorName, setVisitorName] = useState("");
  const [busy, setBusy] = useState(true);
  const [selectedBusy, setSelectedBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadHistory() {
    setBusy(true);
    setError('');
    try {
      setAudits(await call('/api/accessibility/history?limit=100'));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { loadHistory(); try { setVisitorName(window.localStorage.getItem(visitorNameStorageKey) || ""); } catch { /* local storage may be disabled */ } }, []);

  async function openAudit(id) {
    setSelectedBusy(true);
    setError('');
    try {
      setSelected(await call(`/api/accessibility/history/${id}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setSelectedBusy(false);
    }
  }

  function downloadSelectedAccessibilityPdf() {
    if (!selected) return;
    const findings = prioritizedFindings(selected.findings || []).map((finding) => ({
      heading: finding.title || finding.id || "Accessibility finding",
      lines: [
        `Severity: ${pretty(finding.severity)} | WCAG: ${finding.wcagCriterion ? `${finding.wcagCriterion.id} ${finding.wcagCriterion.principle}, Level ${finding.wcagCriterion.level}` : finding.wcag || "Unmapped"}`,
        `Affected elements: ${finding.nodeCount ?? finding.nodes?.length ?? 0}`,
        finding.description,
        ...(finding.nodes || []).flatMap((node) => [`Selector: ${node.selector || "Unavailable"}`, node.explanation ? `Evidence: ${node.explanation}` : "", node.html ? `Element: ${node.html}` : ""]).filter(Boolean),
        finding.codeSuggestion ? `Suggested fix (${finding.codeSuggestion.language}): ${finding.codeSuggestion.note}\n${finding.codeSuggestion.code}` : "",
        finding.helpUrl ? `Guidance: ${finding.helpUrl}` : "",
      ].filter(Boolean),
      imageData: finding.visualReference?.data ? `data:${finding.visualReference.mimeType || "image/jpeg"};base64,${finding.visualReference.data}` : null,
    }));
    const host = domainOf(selected.finalUrl || selected.requestedUrl) || "page";
    const date = new Date(selected.createdAt || Date.now()).toISOString().slice(0, 10);
    downloadPdfReport({
      title: "Page Accessibility Audit",
      subtitle: `${selected.finalUrl || selected.requestedUrl} | ${new Date(selected.createdAt || Date.now()).toLocaleString()} | ${selected.engine || "Automated accessibility checks"}`,
      filename: `${host}-accessibility-audit-${date}.pdf`,
      clientDetails: [["Client", visitorName || "Website owner"], ["Website", selected.finalUrl || selected.requestedUrl], ["Domain", host], ["Audit reference", selected.id || selected._id || "Not available"], ["Audit date", new Date(selected.createdAt || Date.now()).toLocaleString()], ["Audit engine", selected.engine || "Automated accessibility checks"], ["Device profile", pretty(selected.strategy)], ["Audit status", pretty(selected.status || "completed")]],
      scoreValue: selected.score,
      scoreLabel: "Accessibility",
      sections: [
        { heading: "Executive summary", lines: [`Status: ${pretty(selected.status || "completed")}`, accessibilityScoreExplanation(selected.score, selected.passedChecks, selected.testedChecks), `Findings to review: ${selected.failedChecks ?? selected.findings?.length ?? 0} | Device profile: ${pretty(selected.strategy)}`] },
        ...(selected.userNeeds?.enabled ? [{ heading: "Accessibility by user needs", lines: [`Task: ${pretty(selected.userNeeds.task)}`, `Needs checked: ${(selected.userNeeds.profiles || []).map((id) => buddyProfiles.find(([key]) => key === id)?.[1] || pretty(id)).join(", ")}`, `Ease score: ${selected.userNeeds.score == null ? "Not scored" : `${selected.userNeeds.score}/100`}`, ...(selected.userNeeds.verdicts || []).map((item) => `${buddyProfiles.find(([key]) => key === item.profile)?.[1] || pretty(item.profile)}: ${item.verdict} · ${item.easeScore}/100 ease. ${item.explanation}`), ...(selected.userNeeds.findings || []).map((item) => `${pretty(item.severity)}: ${item.title} · ${item.pageUrl}${item.elementSelector ? ` · ${item.elementSelector}` : ""}. ${item.message}${item.fixSuggestion?.note ? ` Suggested fix: ${item.fixSuggestion.note}` : ""}${item.fixSuggestion?.code ? `\n${item.fixSuggestion.code}` : ""}`), ...(selected.userNeeds.notTested || []).map((item) => `What we could not test: ${item}`), selected.userNeeds.limitations || ""] }] : []),
        ...(selected.headless ? [{ heading: "Rendered browser, keyboard and responsive checks", lines: [`Browser engine: ${selected.headless.engine || "Not available"}`, `Final URL: ${selected.headless.finalUrl || selected.finalUrl || selected.requestedUrl || "—"}`, `Focusable controls: ${selected.headless.keyboard?.focusableCount ?? "Not recorded"}`, `Keyboard tab sample: ${formatTabSequence(selected.headless.keyboard?.tabSequence || []) || "Not recorded"}`, `Dialog detected: ${selected.headless.keyboard?.modalDetected == null ? "Not recorded" : selected.headless.keyboard.modalDetected ? "Yes" : "No"}`, `Skip link detected: ${selected.headless.skipLinkDetected == null ? "Not recorded" : selected.headless.skipLinkDetected ? "Yes" : "No"}`, ...(selected.headless.viewportChecks || []).map((item) => `Viewport ${item.width}px: ${item.overflowPx > 0 ? `${item.overflowPx}px horizontal overflow` : "no horizontal overflow detected"}`)] }] : []),
        { heading: "Recommended starting points", lines: prioritizedFindings(selected.findings || [], 5).map((finding, index) => `${index + 1}. ${pretty(finding.severity)} - ${finding.title || finding.id}: ${finding.codeSuggestion?.note || finding.description || "Review the affected elements and apply an appropriate fix."}`).concat(selected.findings?.length ? [] : ["No automated findings were recorded. Continue with manual keyboard and assistive-technology review."]) },
        { heading: "How to use this report", lines: ["Start with critical and high severity findings. Use affected selectors to locate the relevant component, then adapt the suggested code to your page.", "Re-run after publishing changes and manually test keyboard navigation and screen-reader behavior."] },
        ...(selected.limitations ? [{ heading: "Scope and limitations", lines: [selected.limitations] }] : []),
        { heading: "Accessibility findings", lines: findings.length ? [] : ["No automated findings were recorded."] },
        ...findings,
        ...(selected.checks?.length ? [{ heading: "Automated checks", lines: selected.checks.map((check) => `${check.status || "Reviewed"}: ${check.title || check.id}${check.wcagCriterion ? ` · WCAG ${check.wcagCriterion.id}, Level ${check.wcagCriterion.level}` : ""}${check.description ? ` · ${check.description}` : ""}${check.helpUrl ? ` · ${check.helpUrl}` : ""}`) }] : []),
      ],
    });
  }

  function downloadSelectedAccessibilityReport(format) {
    if (!selected) return;
    const report = { reportVersion: 1, generatedAt: new Date().toISOString(), copyright: copyrightMetadata(), reportGuide: accessibilityReportGuide(selected.score, selected.passedChecks, selected.testedChecks), suggestedStartingPoints: prioritizedFindings(selected.findings || [], 8).map(({ title, id, severity, description, codeSuggestion, wcagCriterion, helpUrl }) => ({ title: title || id, severity, description, suggestedFix: codeSuggestion?.note, exampleCode: codeSuggestion?.code, wcagCriterion, helpUrl })), audit: selected };
    let contents;
    let mime;
    let extension;
    if (format === "markdown") {
      const findings = prioritizedFindings(selected.findings || []).map((finding) => [
        `### ${finding.title || finding.id || "Accessibility finding"}`,
        `- Severity: ${pretty(finding.severity)}`,
        `- WCAG: ${finding.wcagCriterion ? `${finding.wcagCriterion.id} ${finding.wcagCriterion.principle}, Level ${finding.wcagCriterion.level}` : finding.wcag || "Unmapped"}`,
        `- Affected elements: ${finding.nodeCount ?? finding.nodes?.length ?? 0}`,
        finding.description || "",
        ...(finding.nodes || []).flatMap((node) => [`- Selector: \`${node.selector || "Unavailable"}\``, node.explanation ? `  - Evidence: ${node.explanation}` : "", node.html ? `  - Element: \`${node.html}\`` : ""]),
        finding.codeSuggestion ? `**Suggested fix (${finding.codeSuggestion.language}):** ${finding.codeSuggestion.note}\n\n\`\`\`\n${finding.codeSuggestion.code}\n\`\`\`` : "",
        finding.helpUrl ? `Guidance: ${finding.helpUrl}` : "",
      ].filter(Boolean).join("\n")).join("\n\n");
      const checks = (selected.checks || []).map((check) => `- ${resultLabel(check.status)}: ${check.title || check.id}${check.wcagCriterion ? ` (WCAG ${check.wcagCriterion.id}, Level ${check.wcagCriterion.level})` : ""}`).join("\n");
      const startingPoints = prioritizedFindings(selected.findings || [], 5).map((finding, index) => `${index + 1}. **${finding.title || finding.id}** (${pretty(finding.severity)}): ${finding.codeSuggestion?.note || finding.description || "Review the affected elements and apply an appropriate fix."}`).join("\n") || "No automated findings were recorded. Continue with manual keyboard and screen-reader review.";
      const userNeedsDetails = selected.userNeeds?.enabled ? `## Accessibility by user needs\n\n**Task:** ${pretty(selected.userNeeds.task)}  \n**Needs checked:** ${(selected.userNeeds.profiles || []).map((id) => buddyProfiles.find(([key]) => key === id)?.[1] || pretty(id)).join(", ")}  \n**Ease score:** ${selected.userNeeds.score == null ? "Not scored" : `${selected.userNeeds.score}/100`}\n\n${(selected.userNeeds.verdicts || []).map((item) => `- **${buddyProfiles.find(([key]) => key === item.profile)?.[1] || pretty(item.profile)}:** ${item.verdict} · ${item.easeScore}/100 ease. ${item.explanation}`).join("\n")}\n\n${(selected.userNeeds.findings || []).map((item) => `### ${item.title}\n\n${pretty(item.severity)} · ${item.pageUrl}${item.elementSelector ? ` · ${item.elementSelector}` : ""}\n\n${item.message}\n\n${item.fixSuggestion?.note || ""}${item.fixSuggestion?.code ? `\n\n\`\`\`\n${item.fixSuggestion.code}\n\`\`\`` : ""}`).join("\n\n") || "No related findings were recorded."}\n\n**What we could not test:** ${(selected.userNeeds.notTested || []).join(" ")}\n\n${selected.userNeeds.limitations || ""}` : "";
      contents = `# Page Accessibility Audit\n\n**Page:** ${selected.finalUrl || selected.requestedUrl}  \n**Completed:** ${new Date(selected.createdAt || Date.now()).toLocaleString()}  \n**Engine:** ${selected.engine || "Automated accessibility checks"}  \n**Device profile:** ${pretty(selected.strategy)}\n\n## Executive summary\n\n${accessibilityScoreExplanation(selected.score, selected.passedChecks, selected.testedChecks)}\n\n${userNeedsDetails}\n\n## What to do first\n\n${startingPoints}\n\n## Findings and suggested fixes\n\n${findings || "No automated findings were recorded."}\n\n## Automated checks\n\n${checks || "No individual checks were recorded."}\n\n## Rendered browser, keyboard and viewport checks\n\n${selected.headless ? `- Browser engine: ${selected.headless.engine || "Not available"}\n- Final URL: ${selected.headless.finalUrl || selected.finalUrl || selected.requestedUrl}\n- Focusable controls: ${selected.headless.keyboard?.focusableCount ?? "Not recorded"}\n- Keyboard tab sample: ${formatTabSequence(selected.headless.keyboard?.tabSequence || []) || "Not recorded"}\n- Skip link: ${selected.headless.skipLinkDetected == null ? "Not recorded" : selected.headless.skipLinkDetected ? "Detected" : "Not detected"}\n${(selected.headless.viewportChecks || []).map((item) => `- Viewport ${item.width}px: ${item.overflowPx > 0 ? `${item.overflowPx}px horizontal overflow` : "no horizontal overflow detected"}`).join("\n")}` : "No rendered-browser run was saved for this audit."}\n\n## How to use this report\n\n1. Start with critical and high severity findings.\n2. Use affected selectors to locate the component and adapt example code to your page.\n3. Re-run the scan, then manually test keyboard navigation and screen-reader behavior.\n\n## Scope and limitations\n\n${selected.limitations || "Automated checks detect only a subset of accessibility issues and do not establish full WCAG conformance."}\n`;
      mime = "text/markdown;charset=utf-8";
      extension = "md";
    } else {
      contents = JSON.stringify(report, null, 2);
      mime = "application/json;charset=utf-8";
      extension = "json";
    }
    if (format === "markdown") contents += `\n\n${exportFooterMarkdown()}\n`;
    const host = domainOf(selected.finalUrl || selected.requestedUrl) || "page";
    const date = new Date(selected.createdAt || Date.now()).toISOString().slice(0, 10);
    const objectUrl = URL.createObjectURL(new Blob([contents], { type: mime }));
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `${host}-accessibility-audit-${date}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return (
    <section className="accessibilityPage">
      <section className="card">
        <div className="rowBetween">
          <div><p className="eyebrow">SAVED PAGE CHECKS</p><h2>Accessibility audit history</h2><p className="muted">Your saved page audits and code suggestions, private to this browser.</p></div>
          <button type="button" className="secondaryButton" onClick={loadHistory} disabled={busy}>{busy ? 'Refreshing…' : 'Refresh history'}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {!busy && <AccessibilityComparePanel audits={audits}/>}
        {busy ? <p className="muted" role="status">Loading saved accessibility audits…</p> : audits.length === 0 ? <div className="emptyState"><b>No accessibility audits saved yet.</b><p>Run a page accessibility audit and it will appear here automatically.</p></div> : (
          <div className="tableWrap accessibilityHistoryTable" tabIndex={0} role="region" aria-label="Saved accessibility audits table">
            <table>
              <caption className="visuallyHidden">Saved accessibility page audits</caption>
              <thead><tr><th scope="col">Page</th><th scope="col">Audited</th><th scope="col">Device</th><th scope="col">Score</th><th scope="col">Issues</th><th scope="col">Actions</th></tr></thead>
              <tbody>{audits.map((audit) => <tr key={audit.id}>
                <th scope="row"><a href={audit.finalUrl || audit.requestedUrl} target="_blank" rel="noreferrer">{audit.requestedUrl}</a><small>{audit.engine}</small>{audit.userNeedsSummary && <small className="historyNeedsBadge">Accessibility by user needs included</small>}</th>
                <td>{new Date(audit.createdAt).toLocaleString()}</td>
                <td>{pretty(audit.strategy)}</td>
                <td>{audit.score == null ? 'Not scored' : `${audit.score}/100`}</td>
                <td>{audit.failedChecks ?? '—'}</td>
                <td><button type="button" className="secondaryButton" onClick={() => openAudit(audit.id)}>{selectedBusy ? 'Loading…' : 'View report'}</button></td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
      {selected && <section className="card accessibilityHistoryReport">
        <div className="auditComplete accessibilityAuditComplete reportSummaryBanner"><span className="completeMark" aria-hidden="true">✓</span><div><ReportTitle url={selected.finalUrl || selected.requestedUrl} accessibility/><p className="reportSummaryMeta"><span>{selected.requestedUrl}</span><span>{new Date(selected.createdAt).toLocaleString()}</span></p></div><div className="auditActions"><button type="button" className="secondaryButton" onClick={downloadSelectedAccessibilityPdf}>Export PDF</button><button type="button" className="secondaryButton" onClick={() => downloadSelectedAccessibilityReport("markdown")}>Download report</button><button type="button" className="secondaryButton" onClick={() => downloadSelectedAccessibilityReport("json")}>Export JSON</button><ShareReportButton report={{...selected,type:"accessibility"}}/><button type="button" className="secondaryButton" onClick={() => setSelected(null)}>Close report</button></div></div>
        <div className="grid">
          <Metric label="Accessibility score" value={selected.score == null ? 'Not scored' : `${selected.score}/100`} detail={selected.engine} />
          <Metric label="Checks passed" value={selected.passedChecks ?? 0} detail={`${selected.testedChecks ?? 0} checks tested`} />
          <Metric label="Issues found" value={selected.failedChecks ?? selected.findings?.length ?? 0} detail={pretty(selected.strategy)} />
        </div>
        {selected.reason && <p className="warnText">Lighthouse note: {selected.reason}</p>}
        <p className="accessibilityLimitations">{selected.limitations}</p>
        {selected.userNeeds?.enabled && <UserNeedsResults data={selected.userNeeds} />}
        {!selected.headless && <p className="accessibilityVisualHint">This saved report has no visual references. Run a new audit with Include rendered browser checks enabled to capture highlighted screenshots.</p>}
        {selected.headless && !(selected.findings || []).some((finding) => finding.visualReference?.data) && <p className="accessibilityVisualHint">Rendered checks ran, but no affected elements were captured in screenshots for this report.</p>}
        {(selected.findings || []).length === 0 ? <div className="emptyState">No automated issues were found in this saved report.</div> : selected.findings.map((finding, index) => <article className="recommendation accessibilityFinding" key={`${finding.id}-${index}`}>
          <div className="rowBetween"><h3>{finding.title}</h3><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div>
          <p>{finding.description}</p>
          <div className="accessibilityMeta"><code>{finding.id}</code>{finding.wcagCriterion && <span>{finding.wcagCriterion.principle} · WCAG {finding.wcagCriterion.id} · Level {finding.wcagCriterion.level}</span>}{finding.wcag && !finding.wcagCriterion && <span>WCAG {finding.wcag}</span>}{finding.nodeCount > 0 && <span>{finding.nodeCount} affected elements</span>}{finding.helpUrl && <a href={finding.helpUrl} target="_blank" rel="noreferrer">Check guidance</a>}</div>
          <VisualReference reference={finding.visualReference} title={finding.title} />
          {finding.helper?.type === "alt-text" && <div className="accessibilityHelper"><b>Alt-text helper · choose by purpose</b><ul>{finding.helper.choices.map((choice) => <li key={choice}>{choice}</li>)}</ul></div>}
          {finding.contrastAlternatives?.length > 0 && <div className="contrastHelper"><b>Accessible color pair ideas</b><p>Sample pairs provided by the audit.</p><div>{finding.contrastAlternatives.map((pair) => <div className="contrastPair" key={`${pair.foreground}-${pair.background}`}><span className="contrastSwatches"><i style={{backgroundColor:pair.foreground}}/><i style={{backgroundColor:pair.background}}/></span><span><b>{pair.foreground} on {pair.background}</b><small>{pair.ratio}:1 contrast</small></span></div>)}</div></div>}
          {finding.nodes?.length > 0 && <details className="accessibilityEvidence"><summary>View affected elements</summary><div className="accessibilityNodes">{finding.nodes.map((node, nodeIndex) => <div key={nodeIndex}><code>{node.selector || 'Element selector unavailable'}</code>{node.html && <pre>{node.html}</pre>}{node.explanation && <p>{node.explanation}</p>}</div>)}</div></details>}
          {finding.codeSuggestion && <div className="accessibilitySuggestion"><b>Suggested code ({finding.codeSuggestion.language})</b><p>{finding.codeSuggestion.note}</p><pre><code>{finding.codeSuggestion.code}</code></pre></div>}
        </article>)}
      </section>}
    </section>
  );
}

function groupAccessibilityFindings(findings) {
  const groups = new Map();
  for (const finding of findings) {
    const key = JSON.stringify([finding.severity || "unspecified", finding.ruleId || finding.title, finding.title]);
    if (!groups.has(key)) groups.set(key, { key, finding, occurrences: [] });
    groups.get(key).occurrences.push(finding);
  }
  return [...groups.values()];
}

function readableAccessibilityMessage(message) {
  return String(message || "").replace(/\b1 form control\(s\)/g, "1 form control").replace(/form control\(s\)/g, "form controls");
}

function AccessibilityFindingGroup({ group, related }) {
  const { finding, occurrences } = group;
  const pages = [...new Set(occurrences.map((item) => item.pageUrl).filter(Boolean))];
  const message = finding.ruleId === "label" && pages.length > 1
    ? "Form controls on these pages are missing accessible labels."
    : readableAccessibilityMessage(finding.message || finding.description);
  const pageLink = (url) => /^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noreferrer">{url}</a> : url;
  return <article>
    <div className="rowBetween"><strong>{finding.title}</strong><span className={`severity ${finding.severity}`}>{finding.severity}</span></div>
    {message && <p>{message}</p>}
    <p className="accessibilityFindingCount">{occurrences.length} occurrence{occurrences.length === 1 ? "" : "s"} across {pages.length} page{pages.length === 1 ? "" : "s"}</p>
    {pages.length > 0 && <p className="muted">{pageLink(pages[0])}</p>}
    {pages.length > 1 && <details className="accessibilityAffectedPages"><summary>Affected pages ({pages.length})</summary>
      <ul>{pages.map((url) => <li key={url}>{pageLink(url)}
        {occurrences.filter((item) => item.pageUrl === url).map((item, index) => <div key={item.id || index}>
          {item.message && item.message !== finding.message && <small>{readableAccessibilityMessage(item.message)}</small>}
          {item.evidence?.snippet && <details><summary>View example</summary><pre>{item.evidence.snippet}</pre></details>}
        </div>)}
      </li>)}</ul>
    </details>}
    {related && <p className="buddyRelatedSeo">Related SEO finding: <b>{related.title}</b>. Coordinate the fix with that item.</p>}
    {pages.length <= 1 && finding.evidence?.snippet && <details><summary>View example</summary><pre>{finding.evidence.snippet}</pre></details>}
    <VisualReference reference={finding.evidence?.screenshotRef} title={finding.title}/>
    {finding.fixSuggestion?.code && <details><summary>Suggested fix</summary><p>{finding.fixSuggestion.note}</p><pre>{finding.fixSuggestion.code}</pre></details>}
  </article>;
}

function AccessibilityLensReport({ data, seoIssues = [], websiteUrl }) {
  const [view, setView] = useState("overview");
  const [severityFilter, setSeverityFilter] = useState("all");
  const findings = data.findings || [];
  const severityOrder = ["blocker", "critical", "high", "major", "medium", "minor", "low", "info"];
  const severityOf = (finding) => String(finding.severity || "unspecified").toLowerCase();
  const severities = [...new Set(findings.map(severityOf))].sort((a, b) => {
    const rank = (value) => severityOrder.includes(value) ? severityOrder.indexOf(value) : severityOrder.length;
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const groupedFindings = groupAccessibilityFindings(findings);
  const severityGroups = severities.filter((severity) => severityFilter === "all" || severityFilter === severity)
    .map((severity) => ({ severity, items: findings.filter((finding) => severityOf(finding) === severity) }));
  function exportFindings() {
    const host = domainOf(websiteUrl || findings.find((finding) => finding.pageUrl)?.pageUrl) || "website";
    const date = new Date().toISOString().slice(0, 10);
    const sections = severityGroups.flatMap((group) => group.items.map((finding) => {
      const suggestion = finding.fixSuggestion || finding.codeSuggestion;
      return {
        heading: finding.title || finding.id || "Accessibility finding",
        lines: [
          `Severity: ${pretty(group.severity)}`,
          finding.wcagCriterion ? `WCAG ${finding.wcagCriterion.id}, Level ${finding.wcagCriterion.level}` : "",
          finding.pageUrl ? `Page: ${finding.pageUrl}` : "",
          finding.elementSelector ? `Element: ${finding.elementSelector}` : "",
          finding.message || finding.description || "",
          finding.evidence?.explanation ? `Evidence: ${finding.evidence.explanation}` : "",
          finding.evidence?.snippet ? `Example: ${finding.evidence.snippet}` : "",
          ...(finding.nodes || []).map((node) => [node.selector, node.explanation, node.html].filter(Boolean).join(" | ")),
          suggestion?.note ? `Suggested fix: ${suggestion.note}` : "",
          suggestion?.code || "",
        ].filter(Boolean),
        imageData: finding.visualReference?.data ? `data:${finding.visualReference.mimeType || "image/jpeg"};base64,${finding.visualReference.data}` : null,
      };
    }));
    downloadPdfReport({
      title: "Accessibility findings",
      subtitle: `${websiteUrl || host} | ${date}${severityFilter === "all" ? "" : ` | ${pretty(severityFilter)} severity`}`,
      filename: `${host}-accessibility-findings-${date}.pdf`,
      scoreValue: data.score,
      scoreLabel: "Accessibility",
      sections: sections.length ? sections : [{ heading: "Findings", lines: ["No findings recorded for this selection."] }],
    });
  }
  const relatedSeoIssue = (finding) => {
    const pattern = /image-alt/.test(finding.ruleId) ? /alt text|image alternative|image description/i
      : /label/.test(finding.ruleId) ? /label|form control/i
        : /link-name/.test(finding.ruleId) ? /link text|link name|link purpose/i
          : /heading/.test(finding.ruleId) ? /heading/i
            : /document-title/.test(finding.ruleId) ? /page title|document title/i : null;
    return pattern ? seoIssues.find((issue) => pattern.test(`${issue.title} ${issue.description}`) && (!finding.pageUrl || !(issue.affectedUrls || []).length || issue.affectedUrls.includes(finding.pageUrl))) : null;
  };
  return <section className="card lensReport" id="accessibility-report">
    <div className="sectionHeading"><div><p className="eyebrow">ACCESSIBILITY LENS</p><h2>Accessibility report</h2><p className="muted">These checks used the same pages from this audit. Automated checks cover only part of the experience.</p></div><div className="accessibilityReportActions"><span className="buddyScore">{data.score == null ? "Not tested" : `${data.score}/100`}</span><button type="button" className="secondaryButton" onClick={exportFindings}>Export accessibility findings</button></div></div>
    <nav className="reportLensTabs" aria-label="Accessibility report sections"><button className={view === "overview" ? "active" : ""} onClick={() => setView("overview")}>Overview</button><button className={view === "findings" ? "active" : ""} onClick={() => setView("findings")}>Findings ({groupedFindings.length})</button><button className={view === "limits" ? "active" : ""} onClick={() => setView("limits")}>What could not be tested</button></nav>
    {view === "overview" && <><div className="buddySummaryStats"><div><b>{data.testedChecks ?? 0}</b><span>checks tested</span></div><div><b>{data.passedChecks ?? 0}</b><span>checks passed</span></div><div><b>{findings.length}</b><span>items to review</span></div></div><p className="buddyLimit">Automated check, not a guarantee. Some problems can only be found by people using the site.</p><p className="muted">No major problems found in what we could test is not a guarantee of full accessibility.</p></>}
    {view === "findings" && findings.length > 0 && <div className="accessibilityFindingFilter"><label htmlFor="accessibility-severity">Filter by severity</label><select id="accessibility-severity" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}><option value="all">All severities</option>{severities.map((severity) => <option key={severity} value={severity}>{pretty(severity)} ({findings.filter((finding) => severityOf(finding) === severity).length})</option>)}</select></div>}
    {view === "findings" && (findings.length ? <div className="buddyFindings">
      {severityGroups.map((group) => {
        const rules = groupAccessibilityFindings(group.items);
        return <section className="buddySeverityGroup" key={group.severity}>
          <h3>{pretty(group.severity)} priority <span className="countBadge">{rules.length}</span></h3>
          {rules.map((rule) => <AccessibilityFindingGroup key={rule.key} group={rule} related={relatedSeoIssue(rule.finding)}/>)}
        </section>;
      })}
    </div> : <p>No major problems found in what we could test.</p>)}
    {view === "limits" && <ul className="buddyLimitList">{(data.notTested || []).map((item) => <li key={item}>{item}</li>)}</ul>}
  </section>;
}

const heroTerms = [
  ["SEO", "heroWordSeo"],
  ["AI VISIBILITY", "heroWordAi"],
  ["ACCESSIBILITY", "heroWordAccess"],
  ["CRAWL", "heroWordCrawl"],
  ["STRUCTURED DATA", "heroWordSchema"],
  ["PAGE SPEED", "heroWordSpeed"],
  ["SITE SIGNALS", "heroWordSignals"],
];

function DraggableHeroWords() {
  const cloudRef = useRef(null);
  const dragRef = useRef(null);
  const offsetsRef = useRef({});
  const frameRef = useRef(0);

  function applyOffset(target, key, x, y) {
    const current = offsetsRef.current[key] || { x: 0, y: 0 };
    const cloudBounds = cloudRef.current?.getBoundingClientRect();
    const bounds = target.getBoundingClientRect();
    if (!cloudBounds) return;
    const baseLeft = bounds.left - current.x;
    const baseTop = bounds.top - current.y;
    const next = {
      x: Math.max(cloudBounds.left - baseLeft, Math.min(cloudBounds.right - baseLeft - bounds.width, x)),
      y: Math.max(cloudBounds.top - baseTop, Math.min(cloudBounds.bottom - baseTop - bounds.height, y)),
    };
    offsetsRef.current[key] = next;
    target.style.setProperty("--drag-x", `${next.x}px`);
    target.style.setProperty("--drag-y", `${next.y}px`);
  }

  function startDrag(event, key) {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    const cloudBounds = cloudRef.current?.getBoundingClientRect();
    if (!cloudBounds) return;
    const current = offsetsRef.current[key] || { x: 0, y: 0 };
    const bounds = target.getBoundingClientRect();
    dragRef.current = {
      key,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      latestX: event.clientX,
      latestY: event.clientY,
      startX: current.x,
      startY: current.y,
      baseLeft: bounds.left - current.x,
      baseTop: bounds.top - current.y,
      width: bounds.width,
      height: bounds.height,
      cloudBounds,
      target,
    };
    target.classList.add("isDragging");
    target.setPointerCapture(event.pointerId);
  }

  function renderDrag(drag) {
    const dx = drag.latestX - drag.startClientX;
    const dy = drag.latestY - drag.startClientY;
    const minX = drag.cloudBounds.left - drag.baseLeft;
    const maxX = drag.cloudBounds.right - drag.baseLeft - drag.width;
    const minY = drag.cloudBounds.top - drag.baseTop;
    const maxY = drag.cloudBounds.bottom - drag.baseTop - drag.height;
    const x = Math.max(minX, Math.min(maxX, drag.startX + dx));
    const y = Math.max(minY, Math.min(maxY, drag.startY + dy));
    offsetsRef.current[drag.key] = { x, y };
    drag.target.style.setProperty("--drag-x", `${x}px`);
    drag.target.style.setProperty("--drag-y", `${y}px`);
  }

  function moveDrag(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.latestX = event.clientX;
    drag.latestY = event.clientY;
    if (!frameRef.current) frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      if (dragRef.current === drag) renderDrag(drag);
    });
  }

  function endDrag(event) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    drag.latestX = event.clientX;
    drag.latestY = event.clientY;
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    renderDrag(drag);
    drag.target.classList.remove("isDragging");
    dragRef.current = null;
  }

  function nudge(key, event) {
    const step = event.shiftKey ? 24 : 12;
    const direction = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!direction) return;
    event.preventDefault();
    const offset = offsetsRef.current[key] || { x: 0, y: 0 };
    applyOffset(event.currentTarget, key, offset.x + direction[0], offset.y + direction[1]);
  }

  return <div className="heroWordCloud" ref={cloudRef} role="group" aria-label="Move the floating tool labels">
    {heroTerms.map(([label, className], index) => {
      return <button key={className} type="button" className={`heroWordSlot ${className}`} aria-label={`Move ${label} label. Drag it, or use arrow keys. Hold Shift for a larger move.`} title="Drag to move; arrow keys also work" onPointerDown={(event) => startDrag(event, className)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={(event) => nudge(className, event)}>
        <span className="heroWord" style={{ "--word-delay": `${-index * 1.7}s` }}>{label}</span>
      </button>;
    })}
  </div>;
}

export default function AuditApp({ initialView = null, sharedSnapshot = null, ownerReport = false, onCloseOwnerReport, onOwnerIssueStatus }) {
  const router = useRouter();
  const [url, setUrl] = useState(""),
    [history, setHistory] = useState([]),
    [audit, setAudit] = useState(sharedSnapshot?.type === "ai" ? sharedSnapshot.snapshot : null),
    [pages, setPages] = useState(sharedSnapshot?.type === "ai" ? sharedSnapshot.snapshot.pages || [] : []),
    [issues, setIssues] = useState(sharedSnapshot?.type === "ai" ? sharedSnapshot.snapshot.issues || [] : []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [tab, setTab] = useState(initialView === "accessibility" ? "accessibility" : "ai");
  const [showHome, setShowHome] = useState(!initialView && !sharedSnapshot);

  function goToOverview() {
    if (window.location.pathname !== "/") {
      router.push("/");
      return;
    }
    setShowHome(true);
    if (window.location.search || window.location.hash) router.replace("/");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function openWorkspace(next) {
    const path = next === "accessibility" ? "/accessibility-audit" : "/ai-visibility-audit";
    if (window.location.pathname !== path) {
      router.push(path);
      return;
    }
    setTab(next);
    if (next === "ai") setAiSection("audit");
    else setAccessibilitySection("page");
    setShowHome(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  const [visitorName, setVisitorName] = useState("");
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [heroLens, setHeroLens] = useState("discovery");
  const [homeSignalTopic, setHomeSignalTopic] = useState("discovery");
  const [aiSection, setAiSection] = useState("audit");
  const [accessibilitySection, setAccessibilitySection] = useState("page");
  const [includeAccessibilityLens, setIncludeAccessibilityLens] = useState(false);
  const [reportLens, setReportLens] = useState("seo");
  const [compareIds, setCompareIds] = useState({ older: "", newer: "" });
  const [comparison, setComparison] = useState(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const [historySite, setHistorySite] = useState("all");
  const [trendSite, setTrendSite] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyStatus, setHistoryStatus] = useState("all");
  const [issueQuery, setIssueQuery] = useState("");
  const [issueStatus, setIssueStatus] = useState("all");
  const [issueSeverity, setIssueSeverity] = useState("all");
  const [openingReport, setOpeningReport] = useState(false);
  const [sharedReport, setSharedReport] = useState(null);
  const [sharedReportError, setSharedReportError] = useState("");
  const historyOpenScrollRef = useRef(false);
  useLayoutEffect(() => {
    if (tab !== "ai" || aiSection !== "audit" || openingReport || !audit || !historyOpenScrollRef.current) return;
    const report = document.getElementById("ai-audit-report");
    if (!report) return;
    historyOpenScrollRef.current = false;
    report.focus({ preventScroll: true });
    report.scrollIntoView({ block: "start", behavior: "instant" });
  }, [tab, aiSection, openingReport, audit]);

  const pollTimerRef = useRef(null);
  const pollFailuresRef = useRef(0);
  const historyRequest = useRef({ pending: null, failures: 0, nextAt: 0 });
  const historySchedule = useRef(null);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyLoad = useCallback(async ({ force = false } = {}) => {
    const request = historyRequest.current;
    if (request.pending) return request.pending;
    if (force) { request.failures = 0; request.nextAt = 0; }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setHistoryError("You are offline. Audit history will refresh when your connection returns.");
      return;
    }
    if (Date.now() < request.nextAt) return;
    setHistoryLoading(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    request.pending = (async () => {
      try {
        const data = await call("/api/audits", { signal: controller.signal });
        setHistory(Array.isArray(data) ? data : []);
        request.failures = 0;
        request.nextAt = 0;
        setHistoryError("");
      } catch (error) {
        if (!navigator.onLine) {
          request.nextAt = 0;
          setHistoryError("You are offline. Audit history will refresh when your connection returns.");
          return;
        }
        request.failures += 1;
        const retryable = !error.status || error.status === 408 || error.status === 429 || error.status >= 500;
        const retry = retryable && request.failures < 4;
        const delay = Math.min(60000, 5000 * 2 ** (request.failures - 1));
        request.nextAt = retry ? Date.now() + delay : Infinity;
        setHistoryError(retry
          ? "Audit history could not be refreshed. We will retry automatically."
          : "Audit history could not be refreshed. Check your connection and try again.");
      } finally {
        window.clearTimeout(timeout);
        request.pending = null;
        setHistoryLoading(false);
      }
    })();
    return request.pending;
  }, []);
  async function open(id) {
    try {
      const a = await call("/api/audits/" + id);
      pollFailuresRef.current = 0;
      setError((current) => current.startsWith("The connection to the audit was interrupted") ? "" : current);
      setAudit(a);
      if (["completed", "failed"].includes(a.status)) {
        const [p, i] = await Promise.all([
          call("/api/audits/" + id + "/pages"),
          call("/api/audits/" + id + "/issues"),
        ]);
        setPages(p);
        setIssues(i);
        setBusy(false);
        setOpeningReport(false);
        historyLoad();
      } else {
        setOpeningReport(false);
        setBusy(true);
        if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = window.setTimeout(() => open(id), 3500);
      }
    } catch (e) {
      // Remote instances can briefly return 502/503 while the API wakes
      // or is busy. Keep the audit attached and retry instead of abandoning it.
      if (e.status && e.status < 500) {
        historyOpenScrollRef.current = false;
        setError(e.message);
        setOpeningReport(false);
        setBusy(false);
        return;
      }
      pollFailuresRef.current += 1;
      const delay = Math.min(30000, 3000 * (2 ** Math.min(pollFailuresRef.current - 1, 4)));
      setError(`The connection to the audit was interrupted. Retrying automatically in ${Math.ceil(delay / 1000)} seconds.`);
      setBusy(true);
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = window.setTimeout(() => open(id), delay);
    }
  }
  async function updateIssueStatus(issue, status) {
    if (ownerReport && onOwnerIssueStatus) {
      try {
        const updated = await onOwnerIssueStatus(issue._id, status);
        setIssues(current => current.map(item => item._id === updated._id ? updated : item));
        setError("");
      } catch (error) { setError(error.message || "Could not update the finding."); }
      return;
    }
    if (sharedSnapshot) {
      setIssues(current => current.map(item => item === issue ? { ...item, status } : item));
      return;
    }
    try {
      const updated = await call(`/api/audits/${audit.id}/issues/${issue._id}`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      setIssues((current) => current.map((item) => item._id === updated._id ? updated : item));
    } catch (e) { setError(e.message); }
  }
  async function downloadAuditReport(format) {
    if (!audit) return;
    setError("");
    let clientReportUrl = "";
    try { clientReportUrl = await createClientReportLink({ ...audit, type: "ai", aiVisibilityScore: audit.summary?.aiVisibilityScore, issues, pages }); }
    catch (error) { setError(`The file will download, but a client report link could not be created: ${error.message}`); }
    const report = {
      reportVersion: 1,
      generatedAt: new Date().toISOString(),
      copyright: copyrightMetadata(),
      reportGuide: aiReportGuide(),
      suggestedStartingPoints: prioritizedFindings(issues, 8).map(({ title, severity, category, description, recommendation, implementationSteps, verification }) => ({ title, severity, category, description, recommendation, implementationSteps, verification })),
      audit: { ...audit, summary: { ...audit.summary, aiVisibility: withoutUnavailableRenderingCheck(audit.summary?.aiVisibility), renderingDiff: audit.summary?.renderingDiff?.status === "tested" ? audit.summary.renderingDiff : null } },
      accessibility: audit.summary?.accessibility || null,
      issues,
      pages,
      clientReportUrl: clientReportUrl || undefined,
    };
    let contents, mime, extension;
    if (format === "markdown") {
      const aiReport = withoutUnavailableRenderingCheck(audit.summary?.aiVisibility);
      const checks = aiReport.checks || [];
      const technical = audit.summary?.technicalSeo;
      const categories = Object.entries(audit.categoryScores || {}).map(([name, score]) => `| ${scoreCategoryLabel(name).replace(/\b\w/g, (letter) => letter.toUpperCase())} | ${fmt(name === "performance" ? scoreCategoryValue(audit, name) : score)} |`).join("\n");
      const conciseFindings = prioritizedFindings(issues, 8).map((item, index) => `${index + 1}. **${item.title}** (${pretty(item.severity)}) — ${item.recommendation || item.description || "Review this item."}`).join("\n") || "No findings were recorded.";
      const checkSummary = checks.map((check) => `- ${check.tested ? (check.passed ? "Passed" : "Needs attention") : "Not tested"}: ${check.name || check.id}`).join("\n") || "- No AI visibility checks were recorded.";
      const schemaSummary = Object.entries(audit.summary?.schemas?.types || {}).map(([type, value]) => `- ${type}: ${value.found ? `found on ${value.urls?.length || 0} page(s)` : "not found"}`).join("\n") || "- Structured data results were not available.";
      const accessibility = audit.summary?.accessibility;
      const accessibilityFindingDetails = (accessibility?.findings || []).map((item, index) => {
        const suggestion = item.fixSuggestion || item.codeSuggestion;
        const nodes = (item.nodes || []).map((node, nodeIndex) => `- Affected element ${nodeIndex + 1}: ${node.selector || "Selector unavailable"}${node.explanation ? `\n  Evidence: ${node.explanation}` : ""}${node.html ? `\n  HTML: \`${node.html}\`` : ""}`).join("\n");
        return [
          `### ${index + 1}. ${item.title || "Accessibility finding"}`,
          `- Priority: ${pretty(item.severity)}${item.wcagCriterion ? ` · WCAG ${item.wcagCriterion.id}, Level ${item.wcagCriterion.level}` : ""}`,
          `- Page: ${item.pageUrl || "Not recorded"}`,
          item.elementSelector ? `- Element: \`${item.elementSelector}\`` : "",
          item.message || item.description || "Review this accessibility finding.",
          item.evidence?.explanation ? `Evidence: ${item.evidence.explanation}` : "",
          nodes,
          suggestion?.note ? `Suggested fix: ${suggestion.note}` : "",
          suggestion?.code ? `\n\`\`\`${suggestion.language || "html"}\n${suggestion.code}\n\`\`\`` : "",
          item.visualReference?.data ? "A highlighted element screenshot is available in the JSON export and shared report." : "",
        ].filter(Boolean).join("\n");
      }).join("\n\n") || "No accessibility findings were recorded.";
      contents = `# Website AI Visibility & SEO Audit

**Website:** ${audit.websiteUrl}<br>**Date:** ${new Date(audit.completedAt || audit.startedAt).toLocaleString()}<br>**Pages reviewed:** ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length}

## Summary

${aiScoreExplanation(audit.summary?.aiVisibilityScore)} Overall score: **${fmt(audit.overallScore)}**. Scores summarize the checks available in this run; they do not predict AI citations or search rankings.

**Coverage:** ${aiReport.testedChecks ?? 0} of ${aiReport.totalChecks ?? 0} AI checks tested (${aiReport.coveragePercent ?? 0}%). A check marked “Not tested” was not counted as a pass.

## Recommended next steps

${conciseFindings}

## Scores by area

| Area | Score |
|---|---:|
${categories || "| No category scores | — |"}

## Page speed and user experience

${pageSpeedQuickSummary(audit.summary?.pagespeed, audit.summary?.crux)}

${accessibility ? `## Accessibility findings

Score: **${accessibility.score == null ? "Not tested" : `${accessibility.score}/100`}** · ${accessibility.testedChecks ?? 0} checks tested · ${accessibility.findings?.length || 0} findings.

Automated check, not a guarantee. Some problems can only be found by people using the site.

${accessibilityFindingDetails}

## What could not be tested

${(accessibility?.notTested || []).map((item) => `- ${item}`).join("\n") || "No additional limitations were recorded."}` : ""}

## Technical SEO at a glance

- Broken links: ${technical?.links?.brokenLinks?.length ?? "Not tested"}
- Redirect issues: ${technical?.links?.redirectChains?.length ?? "Not tested"}
- Sitemap pages not linked internally: ${technical?.sitemap?.orphanPages?.length ?? "Not tested"}
- Language-tag issues: ${technical?.international?.findings?.length ?? "Not tested"}
- Insecure resources: ${technical?.security?.mixedContent?.length ?? "Not tested"}
- Similar-content groups: ${technical?.duplicateContent?.groups?.length ?? "Not tested"}

## AI visibility checks

${checkSummary}

## Structured data

${schemaSummary}

## Crawl coverage

- Pages attempted: ${audit.summary?.crawl?.coverage?.attempted ?? "Not available"}
- Pages fetched: ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length}
- Crawl limit reached: ${audit.summary?.crawl?.coverage?.capReached == null ? "Not available" : audit.summary.crawl.coverage.capReached ? "Yes" : "No"}

For every crawled URL, resource, and technical evidence item, download the JSON report. It contains the complete machine-readable audit record.`;
      mime = "text/markdown;charset=utf-8"; extension = "md";
    } else {
      contents = JSON.stringify(report, null, 2); mime = "application/json;charset=utf-8"; extension = "json";
    }
    if (format === "markdown") {
      contents += clientReportUrl ? `\n\n## Complete online report\n\n**[Open the complete report online](${clientReportUrl})**\n` : "\n\n## Complete online report\n\nA client report link could not be created during export. Use Copy client report link on the audit page.\n";
      contents += `\n${exportFooterMarkdown()}\n`;
    }
    const filenameHost = domainOf(audit.websiteUrl).replace(/[^a-z0-9.-]/g, "-") || "website";
    const filenameDate = new Date(audit.completedAt || audit.startedAt).toISOString().slice(0, 10);
    const objectUrl = URL.createObjectURL(new Blob([contents], { type: mime }));
    const link = document.createElement("a");
    link.href = objectUrl; link.download = `${filenameHost}-audit-${filenameDate}.${extension}`;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(objectUrl);
  }
  async function downloadAiAuditPdf() {
    if (!audit) return;
    setError("");
    let clientReportUrl = "";
    try { clientReportUrl = await createClientReportLink({ ...audit, type: "ai", aiVisibilityScore: audit.summary?.aiVisibilityScore, issues, pages }); }
    catch (error) { setError(`The PDF will download, but a client report link could not be created: ${error.message}`); }
    const aiReport = withoutUnavailableRenderingCheck(audit.summary?.aiVisibility);
    const checks = aiReport.checks || [];
    const technical = audit.summary?.technicalSeo;
    const categoryScores = Object.entries(audit.categoryScores || {}).map(([name, score]) => `${scoreCategoryLabel(name)}: ${fmt(name === "performance" ? scoreCategoryValue(audit, name) : score)}`);
    const accessibility = audit.summary?.accessibility;
    const issueSections = prioritizedFindings(issues, 5).map((item) => ({
      heading: item.title || "Audit finding",
      lines: [
        `Severity: ${pretty(item.severity)} | Status: ${pretty(item.status || "open")} | Category: ${pretty(item.category)}`,
        item.description ? `Finding: ${item.description}` : "",
        item.recommendation ? `Recommended fix: ${item.recommendation}` : "",
        ...(item.implementationSteps || []).map((step, index) => `Step ${index + 1}: ${step}`),
        item.verification ? `How to verify: ${item.verification}` : "",
        ...formatPdfEvidence(item.evidence),
      ].filter(Boolean),
    }));
    const accessibilityFindingSections = (accessibility?.findings || []).map((item, index) => {
      const suggestion = item.fixSuggestion || item.codeSuggestion;
      return {
        heading: `Accessibility finding ${index + 1}: ${item.title || "Review this item"}`,
        lines: [
          `Priority: ${pretty(item.severity)}${item.wcagCriterion ? ` | WCAG ${item.wcagCriterion.id}, Level ${item.wcagCriterion.level}` : ""}`,
          item.pageUrl ? `Page: ${item.pageUrl}` : "",
          item.elementSelector ? `Element: ${item.elementSelector}` : "",
          item.message || item.description || "Review this accessibility finding.",
          item.evidence?.explanation ? `Evidence: ${item.evidence.explanation}` : "",
          ...(item.nodes || []).map((node, nodeIndex) => [`Affected element ${nodeIndex + 1}: ${node.selector || "Selector unavailable"}`, node.explanation ? `Evidence: ${node.explanation}` : "", node.html ? `HTML: ${node.html}` : ""].filter(Boolean).join(" | ")),
          suggestion?.note ? `Suggested fix: ${suggestion.note}` : "",
          ...(suggestion?.code ? [`Suggested code (${suggestion.language || "HTML"}):`, suggestion.code] : []),
        ].filter(Boolean),
        imageData: item.visualReference?.data ? `data:${item.visualReference.mimeType || "image/jpeg"};base64,${item.visualReference.data}` : null,
      };
    });
    const host = domainOf(audit.websiteUrl) || "website";
    const date = new Date(audit.completedAt || audit.startedAt || Date.now()).toISOString().slice(0, 10);
    downloadPdfReport({
      title: "AI Visibility & SEO Audit",
      subtitle: `${audit.websiteUrl} | ${new Date(audit.completedAt || audit.startedAt || Date.now()).toLocaleString()} | Status: ${pretty(audit.status)}`,
      filename: `${host}-ai-visibility-audit-${date}.pdf`,
      clientDetails: [["Client", visitorName || "Website owner"], ["Website", audit.websiteUrl], ["Audit date", new Date(audit.completedAt || audit.startedAt || Date.now()).toLocaleString()], ["Pages reviewed", audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length]],
      scoreValue: audit.summary?.aiVisibilityScore,
      scoreLabel: "AI visibility",
      sections: [
        { heading: "At a glance", lines: [aiScoreExplanation(audit.summary?.aiVisibilityScore), `Overall score: ${fmt(audit.overallScore)} across the categories tested.`, `AI visibility checks: ${aiReport.testedChecks ?? 0} of ${aiReport.totalChecks ?? 0} tested (${aiReport.coveragePercent ?? 0}% coverage).`, `Pages reviewed: ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length} · AI/SEO findings: ${issues.length} · Accessibility findings: ${accessibility?.findings?.length || 0}`] },
        { heading: "Recommended next steps", lines: prioritizedFindings(issues, 5).map((item, index) => `${index + 1}. ${pretty(item.severity)} priority — ${item.title}: ${item.recommendation || item.description || "Review the evidence and decide on a fix."}`).concat(issues.length ? [] : ["No findings were recorded. Re-run after meaningful site changes."]) },
        { heading: "Scores by area", lines: categoryScores.length ? categoryScores : ["No category scores were recorded."] },
        ...formatPageSpeedPdfSections(audit.summary?.pagespeed, audit.summary?.crux),
        ...(accessibility ? [{ heading: "Accessibility findings", lines: [
          `Automated score: ${fmt(accessibility.score)} · ${accessibility.testedChecks ?? 0} checks tested · ${accessibility.findings?.length || 0} findings.`,
          "Automated check, not a guarantee. Some problems can only be found by people using the site.",
          `What could not be tested: ${(accessibility.notTested || []).join(" ") || "No additional limitations were recorded."}`,
        ] }, ...accessibilityFindingSections] : []),
        ...(audit.summary?.renderingDiff?.status === "tested" ? [{ heading: "Page rendering check", lines: renderingCheckMarkdown(audit.summary.renderingDiff).split("\n") }] : []),
        { heading: "Technical SEO at a glance", lines: [
          `Broken links: ${technical?.links?.brokenLinks?.length ?? "Not tested"}`,
          `Redirect issues: ${technical?.links?.redirectChains?.length ?? "Not tested"}`,
          `Sitemap pages not linked internally: ${technical?.sitemap?.orphanPages?.length ?? "Not tested"}`,
          `Language-tag issues: ${technical?.international?.findings?.length ?? "Not tested"}`,
          `Insecure resources: ${technical?.security?.mixedContent?.length ?? "Not tested"}`,
          `Similar-content groups: ${technical?.duplicateContent?.groups?.length ?? "Not tested"}`,
          `Structured data types found: ${Object.values(audit.summary?.schemas?.types || {}).filter((item) => item.found).length}`,
          `AI-readable resources found: ${(audit.summary?.aiResources || []).filter((item) => item.found).length}`,
        ] },
        { heading: "Audit findings and suggested fixes", lines: issueSections.length ? issueSections.flatMap((item) => [item.heading, ...item.lines]) : ["No findings were recorded."] },
        { heading: "Coverage and limitations", lines: [
          `Pages attempted: ${audit.summary?.crawl?.coverage?.attempted ?? "Not available"}`,
          `Pages fetched: ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length}`,
          `Crawl limit reached: ${audit.summary?.crawl?.coverage?.capReached == null ? "Not available" : audit.summary.crawl.coverage.capReached ? "Yes" : "No"}`,
          "Scores are evidence-based heuristics. They do not predict AI citations or search rankings. The JSON export contains full per-page and technical evidence.",
        ] },
        { heading: "Complete online report", lines: [clientReportUrl ? "Open the complete interactive client report:" : "A client report link could not be created. Use Copy client report link on the audit page."], linkUrl: clientReportUrl || null, linkText: clientReportUrl ? "Open the complete report online" : null },
      ],
    });
  }
  async function compareAudits() {
    if (!compareIds.older || !compareIds.newer || compareIds.older === compareIds.newer) return;
    setCompareBusy(true); setError("");
    try {
      const [older, newer, olderIssues, newerIssues] = await Promise.all([
        call(`/api/audits/${compareIds.older}`), call(`/api/audits/${compareIds.newer}`),
        call(`/api/audits/${compareIds.older}/issues`), call(`/api/audits/${compareIds.newer}/issues`),
      ]);
      if (older.hostname !== newer.hostname) throw Error("Choose two audits for the same website to compare them.");
      const key = (i) => `${i.category || ""}:${i.title || ""}`.toLowerCase();
      const oldKeys = new Set(olderIssues.map(key)), newKeys = new Set(newerIssues.map(key));
      setComparison({ older, newer, olderIssues, newerIssues,
        added: newerIssues.filter((i) => !oldKeys.has(key(i))),
        resolved: olderIssues.filter((i) => !newKeys.has(key(i))),
        unchanged: olderIssues.filter((i) => newKeys.has(key(i))),
        verifiedFixed: olderIssues.filter((i) => i.status === "fixed" && !newKeys.has(key(i))),
        stillDetectedFixed: olderIssues.filter((i) => i.status === "fixed" && newKeys.has(key(i))),
      });
    } catch (e) { setError(e.message); setComparison(null); }
    finally { setCompareBusy(false); }
  }
  function resetAudit() {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setUrl("");
    setAudit(null);
    setPages([]);
    setIssues([]);
    setError("");
    setBusy(false);
    pollFailuresRef.current = 0;
    setIssueQuery(""); setIssueSeverity("all"); setIssueStatus("all");
    setTab("ai");
    setAiSection("audit");
  }
  async function submit(e) {
    e.preventDefault();
    if (visitorName.trim()) {
      runAudit(visitorName.trim());
      return;
    }
    setShowNamePrompt(true);
  }
  async function runAudit(name) {
    setBusy(true);
    setError("");
    setAudit(null);
    setPages([]);
    setIssues([]);
    pollFailuresRef.current = 0;
    try {
      const d = await call("/api/audits", {
        method: "POST",
        body: JSON.stringify({ websiteUrl: url, ownerName: name, lenses: includeAccessibilityLens ? ["seo", "accessibility"] : ["seo"] }),
      });
      historyLoad();
      open(d.auditId);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  function continueWithName(name) {
    try { window.localStorage.setItem(visitorNameStorageKey, name); } catch { /* the current run can continue without persistence */ }
    setVisitorName(name);
    setShowNamePrompt(false);
    runAudit(name);
  }
  useEffect(() => {
    if (!sharedSnapshot && initialView && !window.location.hash.startsWith("#client-report=")) historyLoad();
  }, [initialView, historyLoad]);

  useEffect(() => {
    try { setVisitorName(window.localStorage.getItem(visitorNameStorageKey) || ""); } catch { /* local storage may be disabled */ }
  }, []);
  useEffect(() => {
    if (sharedSnapshot) return;
    const match = window.location.hash.match(/^#client-report=([A-Za-z0-9_-]+)$/);
    if (!match) {
      if (window.location.hash.startsWith("#client-report=")) setSharedReportError("This shared audit report link is invalid.");
      return;
    }
    let active = true;
    const token = match[1];
    if (token.startsWith("s_")) {
      call(`/api/public-reports/${encodeURIComponent(token.slice(2))}`).then((result) => {
        if (active && [1, 2].includes(result.report?.version) && ["ai", "accessibility"].includes(result.report.type)) setSharedReport(result.report);
        else if (active) setSharedReportError("This shared audit report could not be opened.");
      }).catch((error) => { if (active) setSharedReportError(error.message || "This shared audit report could not be opened."); });
    } else {
      try {
        const report = decodeShareToken(token);
        if (report.version === 1 && ["ai", "accessibility"].includes(report.type)) setSharedReport(report);
        else setSharedReportError("This shared audit report link is invalid.");
      } catch { if (active) setSharedReportError("This shared audit report link is invalid."); }
    }
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (sharedReport || sharedReportError) delete document.documentElement.dataset.sharedReport;
  }, [sharedReport, sharedReportError]);
  useEffect(() => {
    if (!trendSite && history.length) setTrendSite(domainOf(history.find((a) => a.status === "completed")?.websiteUrl));
  }, [history, trendSite]);
  useEffect(() => {
    if (tab !== "ai" || aiSection !== "history") return;
    let timer;
    let active = true;
    const schedule = () => {
      window.clearTimeout(timer);
      const request = historyRequest.current;
      if (!active || document.hidden || !navigator.onLine || request.nextAt === Infinity) return;
      timer = window.setTimeout(refresh, Math.max(15000, request.nextAt - Date.now()));
    };
    const refresh = async () => {
      if (!active || document.hidden || !navigator.onLine) return;
      await historyLoad();
      if (active) schedule();
    };
    const reconnect = () => {
      historyRequest.current.failures = 0;
      historyRequest.current.nextAt = 0;
      if (!document.hidden && navigator.onLine) refresh();
    };
    const visibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden && navigator.onLine) refresh();
    };
    const offline = () => {
      window.clearTimeout(timer);
      setHistoryError("You are offline. Audit history will refresh when your connection returns.");
    };
    historySchedule.current = schedule;
    refresh();
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      historySchedule.current = null;
      window.clearTimeout(timer);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [tab, aiSection, historyLoad]);
  const counts = Object.fromEntries(
    ["critical", "high", "medium", "low"].map((s) => [
      s,
      issues.filter((i) => i.severity === s).length,
    ]),
  );
  const ai = withoutUnavailableRenderingCheck(audit?.summary?.aiVisibility);
  const recs = issues.filter((i) => i.category === "ai_visibility");
  const issueCounts = Object.fromEntries(["open", "fixed", "ignored"].map((s) => [s, issues.filter((i) => (i.status || "open") === s).length]));
  const visibleIssues = (category) => issues.filter((i) => {
    const matchesCategory = category === "ai" ? i.category === "ai_visibility" : i.category !== "ai_visibility";
    const matchesText = !issueQuery || `${i.title} ${i.description} ${i.category}`.toLowerCase().includes(issueQuery.toLowerCase());
    return matchesCategory && matchesText && (issueSeverity === "all" || i.severity === issueSeverity) && (issueStatus === "all" || (i.status || "open") === issueStatus);
  });
  const technicalIssues = issues.filter((issue) => issue.category !== "ai_visibility");
  const visibleAiIssues = visibleIssues("ai");
  const visibleTechnicalIssues = visibleIssues("technical");
  const priorityIssues = issues.filter((issue) => (issue.status || "open") === "open").slice().sort((a, b) => {
    const severity = { critical: 4, high: 3, medium: 2, low: 1 };
    return (severity[b.severity] || 0) - (severity[a.severity] || 0) || (b.scoreImpact || 0) - (a.scoreImpact || 0) || (b.affectedUrls?.length || 0) - (a.affectedUrls?.length || 0);
  }).slice(0, 3);
  const pageIssueRows = pages.map((page) => {
    const normalizedPage = (() => { try { const u = new URL(page.url); u.hash = ""; return u.href.replace(/\/$/, ""); } catch { return page.url; } })();
    const matching = issues.filter((issue) => (issue.affectedUrls || []).some((url) => { try { const u = new URL(url); u.hash = ""; return u.href.replace(/\/$/, "") === normalizedPage; } catch { return url === page.url; } }));
    return { page, issues: matching };
  });
  const historySites = [...new Map(history.map((a) => [domainOf(a.websiteUrl), a.websiteUrl])).entries()].filter(([host]) => host);
  const historyFiltered = history.filter((a) => (historySite === "all" || domainOf(a.websiteUrl) === historySite) && (historyStatus === "all" || a.status === historyStatus) && (!historyQuery || a.websiteUrl.toLowerCase().includes(historyQuery.toLowerCase())));
  const trendAudits = history.filter((a) => a.status === "completed" && domainOf(a.websiteUrl) === trendSite).slice().reverse().slice(-12);
  const completedHistory = history.filter((a) => a.status === "completed");
  const compareOlder = history.find((a) => a.id === compareIds.older);
  const compareOptions = completedHistory.filter((a) => a.id !== compareIds.older && (!compareOlder || domainOf(a.websiteUrl) === domainOf(compareOlder.websiteUrl)));
  if (openingReport) return <main className="sharedReportLoading auditOpeningScreen" role="status" aria-live="polite">
    <div className="sharedReportLoadingContent">
      <span className="sharedReportSpinner" aria-hidden="true" />
      <h1>Loading your report</h1>
      <p>{error || "Preparing your audit report."}</p>
    </div>
  </main>;
  if (sharedReport) {
    const workspaceReport = upgradeLegacySharedReport(sharedReport);
    if (workspaceReport.snapshot) return <AuditApp initialView={workspaceReport.type} sharedSnapshot={workspaceReport}/>;
    return <ClientReportView report={sharedReport}/>;
  }
  if (sharedReportError) return <main className="clientReportPage"><section className="card"><p className="eyebrow">SHARED CLIENT REPORT</p><h1>Report unavailable</h1><p className="muted">{sharedReportError}</p><a href={window.location.pathname}>Open audit tool</a></section></main>;
  return (
    <>
    <main id="main-content" tabIndex={-1} className={sharedSnapshot ? "sharedWorkspaceReport" : undefined}>
    <a className="skipLink" href="#main-content">Skip to main content</a>
    {sharedSnapshot ? <header className="clientReportHeader"><div><p className="eyebrow">{ownerReport ? "Private owner report" : "Shared client report"}</p><h1>{tab === "accessibility" ? "Page accessibility report" : "AI visibility & SEO report"}</h1><p>Audit results and evidence from the saved report.</p>{sharedSnapshot.legacy && <p className="muted">This older link contains a limited snapshot. Create a new share link from the original audit for the full report.</p>}</div>{ownerReport ? <button type="button" className="secondaryButton ownerHistoryBack" onClick={onCloseOwnerReport}>← Back to audit history</button> : <a href="/ai-visibility-audit">Open audit tool</a>}</header> : !showHome && <AuditWorkspaceHeader tab={tab} onOverview={goToOverview} onSelect={openWorkspace}/>}
      {ownerReport && error && <p role="alert" className="error">{error}</p>}
      {showHome && <section className="landingPage" data-scroll-progress="home">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(publicStructuredData()) }}/>
        <SiteNavigation active="home" onOverview={goToOverview} onRunAudit={() => openWorkspace("ai")}/>
        <div className="landingHero" id="top">
          <HeroParticles />
          <DraggableHeroWords />
          <div className="landingCopy">
            <span className="landingKicker"><i /> A clearer picture of your website</span>
            <h1>Be discoverable.<br/><span>Be accessible.</span></h1>
            <p>One practical workspace to understand how search engines and AI systems discover your site and how people experience your pages.</p>
            <div className="landingActions">
              <Link href="/ai-visibility-audit">Start an AI visibility audit <ActionIcon name="right"/></Link>
              <Link href="/accessibility-audit" className="landingSecondary">Check page accessibility <ActionIcon name="right"/></Link>
            </div>
            <div className="landingTrust"><span>✓ Evidence-led findings</span><span>✓ Clear next steps</span><span>✓ Saved audit history</span></div>
          </div>
          <div className={`landingVisual ${heroLens}Lens`} role="group" aria-label="Interactive audit preview">
            <div className="visualGlow" />
            <div className="orbit orbitOne"/><div className="orbit orbitTwo"/>
            <div className="visualEyebrow"><span className="livePulse"/> EXPLORE AN AUDIT LENS</div>
            <div className="lensSwitch" role="group" aria-label="Choose an audit preview">
              <button type="button" className={heroLens === "discovery" ? "selected" : ""} onClick={() => setHeroLens("discovery")} aria-pressed={heroLens === "discovery"}><span aria-hidden="true">✦</span> AI & SEO</button>
              <button type="button" className={heroLens === "accessibility" ? "selected" : ""} onClick={() => setHeroLens("accessibility")} aria-pressed={heroLens === "accessibility"}><span aria-hidden="true">◉</span> Access</button>
            </div>
            <div className="floatingTag tagSearch"><span>⌕</span> Discover</div>
            <div className="floatingTag tagAi"><span>✦</span> AI ready</div>
            <div className="floatingTag tagAccess"><span>✓</span> Inclusive</div>
            <div className="auditPreview">
              <div className="previewTop"><div><span className="previewDot"/><span className="previewDot"/><span className="previewDot"/></div><span>INTERACTIVE PREVIEW</span><b>•••</b></div>
              <div className="previewHeading" aria-live="polite"><div className="previewMark" aria-hidden="true">{heroLens === "discovery" ? "✦" : <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="12" r="7.25"/><circle className="previewMarkCore" cx="12" cy="12" r="3.25"/></svg>}</div><div><b>{heroLens === "discovery" ? "Search & AI discovery" : "Inclusive page experience"}</b><small>{heroLens === "discovery" ? "See what helps people and AI find you" : "Find barriers and see how to fix them"}</small></div><span className="previewMode">{heroLens === "discovery" ? "DISCOVERY" : "ACCESSIBILITY"}</span></div>
              <div className="previewChecks" key={heroLens} aria-live="polite">
                {(heroLens === "discovery" ? ["Crawler access", "Structured data", "AI-readable content"] : ["Page structure", "Form labels", "Keyboard access"]).map((label) => <span className="previewCheck" key={label}><i aria-hidden="true">✓</i>{label}</span>)}
              </div>
              {[{id:"discovery",icon:"↗",title:"Search visibility",sub:"SEO & AI discovery",color:"blue",width:"78%"},{id:"accessibility",icon:"◉",title:"Page accessibility",sub:"Inclusive experiences",color:"violet",width:"64%"}].map((item) => <button type="button" className={`previewRow ${heroLens === item.id ? "focused" : ""}`} key={item.title} onClick={() => setHeroLens(item.id)} aria-pressed={heroLens === item.id}><span className={`previewIcon ${item.color}`}>{item.icon}</span><span className="previewRowBody"><span><b>{item.title}</b><small>{item.sub}</small></span><span className="previewArrow">{heroLens === item.id ? "✓" : "↗"}</span><span className="previewTrack"><i style={{width:item.width}}/></span></span></button>)}
              <div className="previewSweep" />
            </div>
            <div className="visualCaption"><span className="livePulse"/> {heroLens === "discovery" ? "Find your next discovery opportunity" : "Make every page work for more people"}</div>
          </div>
        </div>
        <div className="homeTicker" role="group" aria-label="Signals covered by this workspace">
          <div className="homeTickerIntro"><span className="homeTickerLive" aria-hidden="true" /><span>Signals in focus</span><small>WHAT YOUR AUDIT CAN CHECK</small></div>
          <div className="homeTickerViewport"><div className="homeTickerTrack">{[0,1].map((copy) => <div className="homeTickerGroup" key={copy} aria-hidden={copy === 1 ? "true" : undefined}>{[["01","Robots & sitemaps"],["02","AI crawler access"],["03","Structured data"],["04","PageSpeed lab checks"],["05","Keyboard & labels"],["06","Real user data"],["07","Site benchmarking"],["08","Side-by-side scores"]].map(([number,label]) => <span className="homeTickerItem" key={number}><i aria-hidden="true">✳</i><span>{label}</span><small>{number}</small></span>)}</div>)}</div></div>
        </div>
        <section className="homeSection homeCapabilities" id="capabilities" aria-labelledby="home-capabilities-title">
          <div className="homeSectionIntro"><div><p className="homeEyebrow">One practical workspace</p><h2 id="home-capabilities-title">One workspace. Three useful lenses.</h2><p>See how your site is discovered, experienced, and performing—then decide what deserves attention first.</p></div><span className="homeSectionBadge"><i aria-hidden="true">✳</i> THREE AUDIT LENSES</span></div>
        <div className="landingCards">
          <article className="landingCard aiCard"><span className="landingCardIcon" aria-hidden="true">✦</span><span className="landingCardLabel">01 · DISCOVERY</span><h3>AI visibility & SEO</h3><p>Check crawler access, AI-readable resources, structured data, useful content, and independent brand references.</p><div className="homeCardSignals" role="group" aria-label="Discovery checks"><span>Robots & sitemap</span><span>AI resources</span><span>Structured data</span></div><Link href="/ai-visibility-audit" className="landingCardAction">Explore visibility audit <ActionIcon name="right"/></Link></article>
          <article className="landingCard accessCard"><span className="landingCardIcon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" focusable="false"><circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.7"/><circle cx="10" cy="10" r="4.5" fill="currentColor"/></svg></span><span className="landingCardLabel">02 · INCLUSION</span><h3>Page accessibility</h3><p>Check a page for accessibility barriers, review affected elements, and get practical code suggestions.</p><div className="homeCardSignals" role="group" aria-label="Accessibility checks"><span>Keyboard paths</span><span>Form labels</span><span>Contrast</span></div><Link href="/accessibility-audit" className="landingCardAction">Explore accessibility audit <ActionIcon name="right"/></Link></article>
          <article className="landingCard performanceCard"><span className="landingCardIcon" aria-hidden="true">↗</span><span className="landingCardLabel">03 · PERFORMANCE</span><h3>PageSpeed & real-user context</h3><p>Review mobile and desktop lab results independently, with field data shown separately when it is available.</p><div className="homeCardSignals" role="group" aria-label="Performance views"><span>Mobile lab</span><span>Desktop lab</span><span>Field data</span></div><a className="landingCardAction" href="#signals">See how performance is measured <ActionIcon name="right"/></a></article>
        </div>
        </section>
        <HomeComparisonSection/>
        <section className="homeSection homeSignals" id="signals" aria-labelledby="home-signals-title">
          <div className="homeSectionIntro"><p className="homeEyebrow">What the tool examines</p><h2 id="home-signals-title">Useful signals, with the context to read them.</h2><p>Different checks answer different questions. The report keeps those signals distinct so you can choose a meaningful next step.</p></div>
          <div className="homeSignalExplorer">
            <div className="homeSignalTabs" role="group" aria-label="Explore audit signal categories">
              {[{id:"discovery",n:"01",label:"AI & SEO discovery"},{id:"performance",n:"02",label:"Performance"},{id:"accessibility",n:"03",label:"Accessibility"}].map((topic) => <button type="button" key={topic.id} className={homeSignalTopic === topic.id ? "active" : ""} aria-pressed={homeSignalTopic === topic.id} onClick={() => setHomeSignalTopic(topic.id)}><span>{topic.n}</span>{topic.label}<b aria-hidden="true">↗</b></button>)}
            </div>
            {homeSignalTopic === "discovery" && <article className="homeSignalContent" aria-live="polite"><div className="homeSignalOverview"><p className="homeEyebrow">AI & SEO discovery</p><h3>Help crawlers understand what your pages are about.</h3><p>Review access, machine-readable resources, structured data, and content clarity. These are observable signals; they do not predict whether an AI system will cite your business.</p><div className="homeSignalCallout"><b>How to use it</b><span>Fix access or clarity issues, then confirm that important pages can be crawled.</span></div><button type="button" className="homeSignalAction" onClick={() => { openWorkspace("ai"); }}>Explore AI visibility audit <ActionIcon name="right"/></button></div><aside className="homeSignalEvidence" aria-label="AI and SEO audit evidence"><div className="homeEvidenceHeading">Inside this audit <span><i aria-hidden="true" /> EVIDENCE-LED</span></div><ul><li><i aria-hidden="true">✓</i><span><b>Crawl access</b><small>Robots.txt, sitemap, and crawler responses</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li><li><i aria-hidden="true">✓</i><span><b>AI-readable resources</b><small>Resources and page content available to supported crawlers</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li><li><i aria-hidden="true">✓</i><span><b>Page meaning</b><small>Structured data, entity details, and useful content</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li></ul><p className="homeEvidenceNote"><i aria-hidden="true" /> Checks depend on the URL, crawl coverage, and available data.</p></aside></article>}
            {homeSignalTopic === "performance" && <article className="homeSignalContent" aria-live="polite"><div className="homeSignalOverview"><p className="homeEyebrow">Performance</p><h3>Understand lab results without mixing devices or data sources.</h3><p>PageSpeed runs provide separate mobile and desktop lab scores. Core Web Vitals field data is a different measure and appears only when Chrome UX Report has enough real-user data.</p><div className="homeSignalCallout"><b>How to use it</b><span>Start with the device and metric that misses your target, then compare after a change.</span></div><button type="button" className="homeSignalAction" onClick={() => { openWorkspace("ai"); }}>Explore audit and performance results <ActionIcon name="right"/></button></div><aside className="homeSignalEvidence" aria-label="Performance audit evidence"><div className="homeEvidenceHeading">Inside this audit <span><i aria-hidden="true" /> DEVICE-SPECIFIC</span></div><ul><li><i aria-hidden="true">✓</i><span><b>Mobile and desktop</b><small>Separate PageSpeed lab runs for each device profile</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li><li><i aria-hidden="true">✓</i><span><b>Performance score</b><small>Average of available device scores; missing results are excluded</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li><li><i aria-hidden="true">✓</i><span><b>Real-user context</b><small>CrUX field data is separate and appears when available</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li></ul><p className="homeEvidenceNote"><i aria-hidden="true" /> Lab results can vary by run, device, and network.</p></aside></article>}
            {homeSignalTopic === "accessibility" && <article className="homeSignalContent" aria-live="polite"><div className="homeSignalOverview"><p className="homeEyebrow">Accessibility</p><h3>Find common barriers and inspect the affected elements.</h3><p>Automated checks can surface issues such as missing labels, low contrast, and unclear page structure. They help guide review, but cannot confirm full WCAG conformance on their own.</p><div className="homeSignalCallout"><b>How to use it</b><span>Review each finding in context, test keyboard paths, and verify fixes with people and assistive technology.</span></div><button type="button" className="homeSignalAction" onClick={() => { openWorkspace("accessibility"); }}>Explore accessibility audit <ActionIcon name="right"/></button></div><aside className="homeSignalEvidence" aria-label="Accessibility audit evidence"><div className="homeEvidenceHeading">Inside this audit <span><i aria-hidden="true" /> PRACTICAL FINDINGS</span></div><ul><li><i aria-hidden="true">✓</i><span><b>Page structure</b><small>Headings, accessible names, and semantic landmarks</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li><li><i aria-hidden="true">✓</i><span><b>Keyboard and forms</b><small>Focus order, labels, and interaction access</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li><li><i aria-hidden="true">✓</i><span><b>Contrast and barriers</b><small>Automated findings with affected elements and suggestions</small></span><b className="homeEvidenceArrow" aria-hidden="true">↗</b></li></ul><p className="homeEvidenceNote"><i aria-hidden="true" /> Automated checks guide review; manual testing is still needed.</p></aside></article>}
          </div>
          <p className="homeScoreNote"><b>About the scores:</b> results summarize the signals the audit could test. Not-tested checks are excluded; scores are not guarantees of rankings, AI citations, or accessibility compliance.</p>
        </section>
        <section className="homeWorkflow" id="how-it-works" aria-labelledby="home-workflow-title">
          <div className="homeSectionIntro"><p className="homeEyebrow">A practical way to use your report</p><h2 id="home-workflow-title">Turn findings into a better next audit.</h2><p>Use evidence to choose a fix, then verify what changed.</p></div>
          <ol className="homeWorkflowSteps">
            <li><details open><summary><span>01</span><b>Start with the highest impact</b><i aria-hidden="true">+</i></summary><p>Review critical and high-severity findings first, then consider the pages and templates they affect.</p></details></li>
            <li><details><summary><span>02</span><b>Check the evidence</b><i aria-hidden="true">+</i></summary><p>Open the affected URL, inspect the supporting evidence, and confirm the recommendation applies to your setup.</p></details></li>
            <li><details><summary><span>03</span><b>Make a focused change</b><i aria-hidden="true">+</i></summary><p>Fix one meaningful issue at a time so you can understand the effect and avoid unnecessary changes.</p></details></li>
            <li><details><summary><span>04</span><b>Run it again</b><i aria-hidden="true">+</i></summary><p>Re-audit the site and compare the new evidence. Performance scores may vary between runs.</p></details></li>
          </ol>
        </section>
        <section className="homeSection homeGuides" id="guides" aria-labelledby="home-guides-title">
          <div className="homeSectionIntro"><div><p className="homeEyebrow">Resource library</p><h2 id="home-guides-title">Practical audit guides.</h2><p>Explore how to read the signals and turn findings into useful improvements.</p></div><Link className="readingLink" href="/guides">All guides →</Link></div>
          <div className="readingCards">
            <Link href="/guides/ai-visibility"><small>AI discovery</small><strong>Understanding AI visibility</strong><span>Learn what readiness signals can tell you.</span><b>Read guide →</b></Link>
            <Link href="/guides/accessibility-audits"><small>Accessibility</small><strong>A practical accessibility guide</strong><span>Combine automated findings with manual checks.</span><b>Read guide →</b></Link>
            <Link href="/guides/competitor-benchmarking"><small>Benchmarking</small><strong>Website competitor benchmarking</strong><span>Compare evidence and prioritize meaningful gaps.</span><b>Read guide →</b></Link>
          </div>
        </section>
        <section className="homeFaq" id="faq" aria-labelledby="home-faq-title">
          <div className="homeSectionIntro"><p className="homeEyebrow">Good to know</p><h2 id="home-faq-title">Useful answers before you run a scan.</h2><p>Know what an automated audit can tell you—and where a closer review still matters.</p></div>
          <div className="homeFaqList">
            {homepageFaq.map(([question, answer]) => <details key={question}><summary>{question}<i aria-hidden="true">+</i></summary><p>{answer}</p></details>)}
          </div>
        </section>

        <div className="landingBottom"><span className="bottomSpark" aria-hidden="true">✳</span><div><b>Better websites start with knowing what to improve.</b><p>Run an audit to get practical recommendations grounded in what it can check.</p></div><button type="button" className="landingBottomAction" onClick={() => { openWorkspace("ai"); }}>Run your first audit <ActionIcon name="right"/></button></div>
        <div className="landingBottom compareBottomBanner">
          <span className="bottomSpark" aria-hidden="true">↔</span>
          <div><b>See how your site compares.</b><p>Benchmark two websites side by side across AI visibility, technical SEO, and performance.</p></div>
          <Link className="homeNavCta landingBottomAction" href="/compare">Compare sites <ActionIcon name="right"/></Link>
        </div>
        <div className="homeDisclaimers" role="group" aria-label="Audit limitations">
          <p><span className="homeDisclaimerLabel">Audit scope</span><span>Automated findings are signals to guide review, not guarantees of rankings, citations, legal compliance, or full accessibility.</span></p>
          <p><span className="homeDisclaimerLabel">AI visibility</span><span>Scores reflect observable site signals; they do not measure citations or rankings in ChatGPT, Gemini, Claude, Perplexity, or other AI systems.</span></p>
        </div>
      </section>}
      {!showHome && <>
      {!sharedSnapshot && tab === "ai" && <nav className="tabs secondaryTabs" aria-label="AI visibility views">
        <button type="button" className={aiSection === "audit" ? "active" : ""} aria-pressed={aiSection === "audit"} onClick={() => setAiSection("audit")}>AI Visibility Audit</button>
        <button type="button" className={aiSection === "history" ? "active" : ""} aria-pressed={aiSection === "history"} onClick={() => setAiSection("history")}>Audit History</button>
      </nav>}
      {!sharedSnapshot && tab === "accessibility" && <nav className="tabs secondaryTabs" aria-label="Accessibility views">
        <button type="button" className={accessibilitySection === "page" ? "active" : ""} aria-pressed={accessibilitySection === "page"} onClick={() => setAccessibilitySection("page")}>Accessibility Audit</button>
        <button type="button" className={accessibilitySection === "history" ? "active" : ""} aria-pressed={accessibilitySection === "history"} onClick={() => setAccessibilitySection("history")}>Accessibility History</button>
      </nav>}
      {tab === "accessibility" && accessibilitySection === "page" && <AccessibilityAuditPanel sharedResult={sharedSnapshot?.snapshot} ownerReport={ownerReport} onViewHistory={ownerReport ? onCloseOwnerReport : () => setAccessibilitySection("history")} />}
      {tab === "accessibility" && accessibilitySection === "history" && <AccessibilityHistoryPanel />}
      {tab === "ai" && aiSection === "audit" && (
        <>
          {!sharedSnapshot && <section className="card">
            <h2>Run an AI visibility audit</h2>
            <p className="muted">
              See how well your public website supports search crawlers and AI assistants. Review crawl access, structured data, useful content, and independent brand references, then get practical next steps.
            </p>
            <form onSubmit={submit}>
              <div className="auditFormField">
                <label className="auditUrlLabel" htmlFor="audit-website-url">Website URL</label>
                <input
                  id="audit-website-url"
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  autoComplete="url"
                  aria-describedby="audit-url-help"
                  placeholder="https://example.com"
                />
                <small id="audit-url-help" className="auditUrlHelp">Enter the full public URL, including https://.</small>
              </div>
              <button type="submit" disabled={busy || !url.trim()}>
                {busy ? "Audit running…" : "Run AI visibility audit"}
              </button>
              <button type="button" className="secondaryButton" onClick={resetAudit}>
                Reset for new audit
              </button>
            </form>
            <label className="lensSelector"><input type="checkbox" checked={includeAccessibilityLens} onChange={(event) => setIncludeAccessibilityLens(event.target.checked)} /><span><b>Include Accessibility Buddy checks</b><small>Review accessibility across the same crawl. Findings, evidence and fix suggestions are added to the saved audit, PDF, downloads and client report link.</small></span></label>
            {showNamePrompt && <NamePrompt initialName={visitorName} onContinue={continueWithName} onCancel={() => setShowNamePrompt(false)} />}
            {error && <p className="error" role="alert">{error}</p>}
          </section>}
          {audit && (
            <div className="aiAuditReport" id="ai-audit-report" tabIndex={-1} data-scroll-progress={audit.status === "completed" ? "report" : undefined}>
              {audit.status === "completed" && <section className="auditComplete reportSummaryBanner"><span className="completeMark" aria-hidden="true">✓</span><div><ReportTitle url={audit.websiteUrl}/><p className="reportSummaryMeta"><span>{audit.websiteUrl}</span><span>{new Date(audit.completedAt || audit.startedAt).toLocaleString()}</span></p></div><div className="auditActions"><button className="secondaryButton" onClick={downloadAiAuditPdf}>Export PDF</button><button className="secondaryButton" onClick={() => downloadAuditReport("markdown")}>Download report</button><button className="secondaryButton" onClick={() => downloadAuditReport("json")}>Export JSON</button>{(!sharedSnapshot || ownerReport) && <ShareReportButton report={{...audit,type:"ai",aiVisibilityScore:audit.summary?.aiVisibilityScore,issues,pages}}/>}{(!sharedSnapshot || ownerReport) && <button className={ownerReport ? "secondaryButton ownerHistoryBack" : "secondaryButton"} onClick={ownerReport ? onCloseOwnerReport : () => setAiSection("history")}>{ownerReport ? "Back to audit history" : "View history"}</button>}</div></section>}
              <div className="grid">
                <Metric
                  label="AI visibility score"
                  value={fmt(audit.summary?.aiVisibilityScore)}
                  detail={`${ai?.testedChecks ?? 0}/${ai?.totalChecks ?? 0} AI checks tested · ${ai?.coveragePercent ?? (ai?.totalChecks ? Math.round((ai.testedChecks / ai.totalChecks) * 100) : 0)}% coverage`}
                />
                <Metric
                  label="Overall score"
                  value={fmt(audit.overallScore)}
                  detail="Weighted across tested categories"
                />
                <Metric
                  label="Pages crawled"
                  value={pages.length}
                  detail="Maximum 10 pages"
                />
                <Metric
                  label="AI recommendations"
                  value={recs.length}
                  detail="Prioritized improvement actions"
                />
              </div>
              {audit.status === "completed" && audit.summary?.accessibility && <section className="reportLensSwitcher" aria-labelledby="report-lens-title"><div className="reportLensSwitcherHeading"><p className="eyebrow">YOUR AUDIT RESULTS</p><h2 id="report-lens-title">Choose a report section</h2><p>Switch between your search and AI results and the accessibility review.</p></div><div className="reportLensTopTabs" role="tablist" aria-label="Audit report sections" onKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === "Home" ? "seo" : event.key === "End" ? "accessibility" : reportLens === "seo" ? "accessibility" : "seo";
                setReportLens(next);
                document.getElementById(next === "seo" ? "audit-report-seo-tab" : "audit-report-accessibility-tab")?.focus();
              }}>
                <button type="button" role="tab" id="audit-report-seo-tab" aria-controls="audit-report-seo-panel" aria-selected={reportLens === "seo"} tabIndex={reportLens === "seo" ? 0 : -1} className={reportLens === "seo" ? "active" : ""} onClick={() => setReportLens("seo")}><span className="reportLensIndex">01</span><span className="reportLensTabCopy"><strong>SEO & AI visibility</strong><small>Crawl, technical SEO, page speed, and AI discovery findings</small></span><span className="reportLensTabState">{reportLens === "seo" ? "Viewing" : "View results"}</span></button>
                <button type="button" role="tab" id="audit-report-accessibility-tab" aria-controls="audit-report-accessibility-panel" aria-selected={reportLens === "accessibility"} tabIndex={reportLens === "accessibility" ? 0 : -1} className={reportLens === "accessibility" ? "active" : ""} onClick={() => setReportLens("accessibility")}><span className="reportLensIndex">02</span><span className="reportLensTabCopy"><strong>Accessibility review</strong><small>Page barriers, affected elements, and practical fixes</small></span><span className="reportLensTabState">{reportLens === "accessibility" ? "Viewing" : "View results"}</span></button>
              </div></section>}
              {audit.status === "completed" && audit.summary?.accessibility && <div id="audit-report-accessibility-panel" role="tabpanel" aria-labelledby="audit-report-accessibility-tab" hidden={reportLens !== "accessibility"} tabIndex={0}>{reportLens === "accessibility" && <AccessibilityLensReport data={audit.summary.accessibility} seoIssues={issues} websiteUrl={audit.websiteUrl} />}</div>}
              <div id="audit-report-seo-panel" role={audit.summary?.accessibility ? "tabpanel" : undefined} tabIndex={audit.summary?.accessibility ? 0 : undefined} aria-labelledby={audit.summary?.accessibility ? "audit-report-seo-tab" : undefined} hidden={Boolean(audit.summary?.accessibility) && reportLens === "accessibility"}>
              {audit.status === "completed" && audit.summary?.renderingDiff?.status === "tested" && <RenderingCheckPanel data={audit.summary.renderingDiff} />}
              {audit.status === "completed" && issues.length > 0 && <section className="card startHerePanel"><div><p className="eyebrow">A SIMPLE PLACE TO START</p><h2>Your highest-priority fixes</h2><p className="muted">Start with serious issues that affect important pages, then re-run the audit to check what changed.</p></div>{priorityIssues.length ? <ol>{priorityIssues.map((issue,index)=><li key={issue._id || issue.title}><span className={`severity ${issue.severity}`}>{pretty(issue.severity)}</span><div><b>{issue.title}</b><small>{pretty(issue.category)} · {pretty(issue.effort)} effort{issue.scoreImpact ? ` · up to ${issue.scoreImpact} heuristic points` : ""}{issue.affectedUrls?.length ? ` · ${issue.affectedUrls.length} affected pages` : ""}</small></div></li>)}</ol> : <p className="emptyState">No open fixes right now. Check the filters for fixed or ignored findings.</p>}<button type="button" className="secondaryButton" onClick={()=>document.getElementById("ai-priority-plan")?.scrollIntoView({behavior:"smooth",block:"start"})}>Review fix details</button></section>}
              {["queued", "running"].includes(audit.status) && (
                <section className="card liveProgress" aria-live="polite">
                  <div className="rowBetween">
                    <h2>Live audit progress</h2>
                    <b>{audit.progress?.percent ?? 0}%</b>
                  </div>
                  <div
                    className="liveProgressTrack"
                    role="progressbar"
                    aria-label="Audit progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={audit.progress?.percent ?? 0}
                  >
                    <div
                      className="liveProgressFill"
                      style={{ width: `${Math.min(100, Math.max(0, audit.progress?.percent ?? 0))}%` }}
                    />
                  </div>
                  <p><b>{pretty(audit.progress?.stage || audit.status)}</b> · {audit.progress?.message || "Waiting for audit worker…"}</p>
                  <div className="meta">
                    Pages fetched: {audit.progress?.pagesFetched ?? 0} ·
                    Pages attempted: {audit.progress?.pagesAttempted ?? 0} ·
                    Crawl limit: {audit.progress?.totalPages ?? "—"} ·
                    Crawl errors: {audit.progress?.crawlErrors ?? 0}
                  </div>
                </section>
              )}
              {audit.error && (
                <section className="card error">
                  Audit error: {audit.error}
                </section>
              )}
              <section className="card">
                <h2>AI visibility score breakdown</h2>
                <p className="muted">
                  AI visibility is the dominant scoring component. Not-tested checks are excluded. Performance is the average of the available mobile and desktop PageSpeed lab scores.
                </p>
                <div className="scoreGrid">
                  {cats.map((c) => (
                    <div key={c} className="scoreItem">
                      <div className="rowBetween">
                        <b>{scoreCategoryLabel(c)}</b>
                        <b>{fmt(scoreCategoryValue(audit, c))}</b>
                      </div>
                      <div className="bar">
                        <span
                          style={{
                            width: `${scoreCategoryValue(audit, c) ?? 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="muted performanceScoreNote">Mobile: {fmt(audit.summary?.pagespeed?.mobile?.scores?.performance)} · Desktop: {fmt(audit.summary?.pagespeed?.desktop?.scores?.performance)} · The performance score is their average; unavailable device results are excluded.</p>
                <p>{ai?.note}</p>
              </section>
              <AIGeneratorPanel audit={audit} pages={pages} />
              <IntelligenceWorkspace key={audit.id} audit={audit} pages={pages} issues={issues} />
              <PageSpeedPanel data={audit.summary?.pagespeed} crux={audit.summary?.crux} shared={Boolean(sharedSnapshot && !ownerReport)} previousAudit={history.filter((item) => item.status === "completed" && item.id !== audit.id && domainOf(item.websiteUrl) === domainOf(audit.websiteUrl) && new Date(item.startedAt || 0) < new Date(audit.completedAt || audit.startedAt || Date.now())).sort((a,b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0))[0] || null} />
              <TechnicalSeoPanel data={audit.summary?.technicalSeo} crawledPages={pages} />
              {audit.status === "completed" && pages.length > 0 && <section className="card pageIssueSection"><details><summary>Page-by-page audit findings <span className="countBadge">{pages.length} pages</span></summary><p className="muted">Findings are matched to pages when the audit identified affected URLs. Site-wide findings may not be listed against an individual page.</p><div className="tableWrap"><table><thead><tr><th>Page</th><th>HTTP</th><th>Content</th><th>Issues</th><th>Next step</th></tr></thead><tbody>{pageIssueRows.map(({page,issues:pageFindings},index)=><tr key={page._id || page.url || index}><td><a href={page.url} target="_blank" rel="noreferrer">{page.title || page.url}</a><small>{page.url}</small></td><td>{page.statusCode ?? page.fetchStatus ?? "—"}</td><td>{page.wordCount == null ? "—" : `${page.wordCount} words`}</td><td>{pageFindings.length ? <>{pageFindings.length} issue{pageFindings.length===1?"":"s"}<small>{pageFindings.map((item)=>item.title).join(" · ")}</small></> : <span className="status good">No linked findings</span>}</td><td>{pageFindings[0]?.recommendation || (pageFindings.length ? "Review findings" : "No page-specific fix listed")}</td></tr>)}</tbody></table></div></details></section>}
              {issues.length > 0 && <section className="card issueToolbar">
                <div className="sectionHeading"><div><p className="eyebrow">FINDINGS WORKSPACE</p><h2>Track audit findings</h2><p className="muted">Search findings, filter by severity or status, and update each item as you work.</p></div><div className="issueStatusCounts">{["open","fixed","ignored"].map((s) => <span key={s} className={`issueCount ${s}`}><b>{issueCounts[s]}</b> {pretty(s)}</span>)}</div></div>
                <div className="issueSeverityCounts" role="group" aria-label="Findings by severity">{["critical","high","medium","low"].map((s) => <div key={s} className={`severityCount ${s}`}><span>{pretty(s)}</span><b>{counts[s]}</b></div>)}</div>
                <div className="issueFilters"><input type="search" value={issueQuery} onChange={(e) => setIssueQuery(e.target.value)} placeholder="Search findings or categories" aria-label="Search findings"/><select value={issueSeverity} onChange={(e) => setIssueSeverity(e.target.value)} aria-label="Filter findings by severity"><option value="all">All severities</option>{["critical","high","medium","low"].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select><select value={issueStatus} onChange={(e) => setIssueStatus(e.target.value)} aria-label="Filter findings by status"><option value="all">All statuses</option>{["open","fixed","ignored"].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select><button className="secondaryButton" onClick={() => {setIssueQuery("");setIssueSeverity("all");setIssueStatus("all");}}>Clear filters</button></div>
              </section>}
              <section className="card" id="ai-priority-plan">
                <div className="sectionHeading">
                  <h2>Priority AI visibility improvement plan</h2>
                  {recs.length > 0 && <SectionTaskExport issues={recs} title="AI visibility plan" filename="ai-visibility-improvement-plan" websiteUrl={audit.websiteUrl}/>}
                </div>
                {visibleAiIssues.length === 0 ? (
                  <p>
                    {recs.length === 0 ? "No AI visibility recommendations were generated from the tested signals. Review test coverage before concluding the site is fully optimized." : "No AI findings match these filters. Clear filters to see all AI findings."}
                  </p>
                ) : (
                  visibleAiIssues.map((r, i) => (
                    <article className="recommendation" key={r._id || i}>
                      <div className="rowBetween">
                        <h3>
                          {i + 1}. {r.title}
                        </h3>
                        <span className={`severity ${r.severity}`}>
                          {r.severity}
                        </span>
                      </div>
                      <div className="issueStatusRow"><span>Issue status</span><select aria-label={`Status for ${r.title}`} value={r.status || "open"} onChange={(e) => updateIssueStatus(r, e.target.value)}><option value="open">Open</option><option value="fixed">Fixed</option><option value="ignored">Ignored</option></select></div>
                      <p>{r.description}</p>
                      <EvidencePreview issue={r}/>
                      <p>
                        <b>Recommended fix:</b> {r.recommendation}
                      </p>
                      <div className="meta">
                        {r.affectedUrls?.length ? `${r.affectedUrls.length} affected page${r.affectedUrls.length === 1 ? "" : "s"} · ` : ""}Effort: {pretty(r.effort)} · Potential score impact:{" "}
                        {r.scoreImpact ?? "—"} points (heuristic)
                      </div>
                      {r.implementationSteps?.length > 0 && (
                        <>
                          <b>Implementation steps</b>
                          <ol>
                            {r.implementationSteps.map((s, j) => (
                              <li key={j}>{s}</li>
                            ))}
                          </ol>
                        </>
                      )}
                      <p>
                        <b>How to verify:</b>{" "}
                        {r.verification ||
                          "Re-run the audit and inspect the evidence."}
                      </p>
                      <details>
                        <summary>Evidence</summary>
                        <EvidenceData value={r.evidence}/>
                        {(r.affectedUrls || []).map((u) => (
                          <p key={u}>
                            <a href={u} target="_blank" rel="noreferrer">
                              {u}
                            </a>
                          </p>
                        ))}
                      </details>
                    </article>
                  ))
                )}
              <section className="technicalPlanSection" aria-labelledby="technical-plan-heading">
                <div className="sectionHeading">
                  <h3 id="technical-plan-heading" className="planSubheading">SEO &amp; technical issues</h3>
                  {technicalIssues.length > 0 && <SectionTaskExport issues={technicalIssues} title="SEO & technical issues" filename="seo-technical-issues" websiteUrl={audit.websiteUrl}/>}
                </div>
                {visibleTechnicalIssues.length === 0 ? (
                  <p className="muted">No technical findings match these filters.</p>
                ) : (
                  visibleTechnicalIssues.map((issue, index) => (
                    <article className="recommendation" key={issue._id || issue.title}>
                      <div className="rowBetween"><h4>{visibleAiIssues.length + index + 1}. {issue.title} <span className={`severity ${issue.severity}`}>{pretty(issue.severity)}</span></h4><select aria-label={`Status for ${issue.title}`} value={issue.status || "open"} onChange={(e) => updateIssueStatus(issue, e.target.value)}><option value="open">Open</option><option value="fixed">Fixed</option><option value="ignored">Ignored</option></select></div>
                      <p>{issue.description}</p>
                      <EvidencePreview issue={issue}/>
                      <p><b>Recommended fix:</b> {issue.recommendation}</p>
                      {issue.affectedUrls?.length > 0 && <p className="muted issueAffectedCount">Affects {issue.affectedUrls.length} page{issue.affectedUrls.length === 1 ? "" : "s"}. Open Evidence to review the URLs.</p>}
                    </article>
                  ))
                )}
              </section>
              </section>
              <section className="card aiVisibilityChecks">
                <h2>AI visibility checks</h2>
                <p className="muted">Each result is tied to the evidence collected for this audit. Checks marked not tested are excluded from the score; a passed check is not a promise of AI citations.</p>
                <div className="tableWrap" tabIndex={0} role="region" aria-label="AI visibility checks table">
                  <table>
                    <caption className="visuallyHidden">AI visibility checks and their evidence</caption>
                    <thead>
                      <tr>
                        <th scope="col">Check</th>
                        <th scope="col">Result</th>
                        <th scope="col">Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(ai?.checks || []).map((c) => (
                        <tr key={c.name}>
                          <th scope="row">{c.name}</th>
                          <td>
                            <Status
                              value={
                                !c.tested
                                  ? "not_tested"
                                  : c.passed
                                    ? "passed"
                                    : "needs_attention"
                              }
                            />
                          </td>
                          <td>
                            <div className="evidenceCode"><EvidenceData value={c.evidence}/></div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="card">
                <h2>Audit evidence</h2>
                <p>
                  Pages attempted:{" "}
                  {audit.summary?.crawl?.coverage?.attempted ?? "—"} ·
                  robots.txt: {audit.summary?.robots?.status || "Not Tested"} ·
                  PageSpeed mobile:{" "}
                  {audit.summary?.pagespeed?.mobile?.scores?.performance ??
                    "Not Tested"}{" "}
                  · desktop:{" "}
                  {audit.summary?.pagespeed?.desktop?.scores?.performance ??
                    "Not Tested"}
                </p>
                <details>
                  <summary>AI crawler policy</summary>
                  <EvidenceData value={audit.summary?.aiCrawlers || []}/>
                </details>
                <details>
                  <summary>AI resources</summary>
                  <EvidenceData value={audit.summary?.aiResources || []}/>
                </details>
              </section>
              </div>
            </div>
          )}
        </>
      )}
      {tab === "ai" && aiSection === "history" && (
        <section className="card">
          <div className="sectionHeading historyHeading"><div><p className="eyebrow">MONITORING</p><h2>Audit history & trends</h2><p className="muted">Your audits saved in this browser only. Follow score movement and compare completed runs.</p></div><span className="countBadge">{history.length} saved audits</span></div>
          {historyError && <div className="historyConnectionNotice" role="status"><span>{historyError}</span><button type="button" className="secondaryButton" disabled={historyLoading} onClick={async () => { await historyLoad({ force: true }); historySchedule.current?.(); }}>{historyLoading ? "Refreshing…" : "Retry history"}</button></div>}
          <section className="trendPanel"><div className="rowBetween"><div><h3>Score trend</h3><p className="muted">Last 12 completed audits for one website.</p></div><select aria-label="Choose website for score trend" value={trendSite} onChange={(e) => setTrendSite(e.target.value)}>{historySites.map(([host, siteUrl]) => <option key={host} value={host}>{host || siteUrl}</option>)}</select></div><ScoreTrend audits={trendAudits}/></section>
          <div className="compareControls">
            <label>Earlier audit<select value={compareIds.older} onChange={(e) => {setCompareIds({older:e.target.value,newer:""});setComparison(null);}}><option value="">Choose an audit</option>{completedHistory.map((a) => <option key={a.id} value={a.id}>{a.websiteUrl} · {new Date(a.startedAt).toLocaleString()}</option>)}</select></label>
            <label>Later audit<select value={compareIds.newer} onChange={(e) => {setCompareIds((v) => ({ ...v, newer: e.target.value }));setComparison(null);}}><option value="">Choose a later audit</option>{compareOptions.map((a) => <option key={a.id} value={a.id}>{a.websiteUrl} · {new Date(a.startedAt).toLocaleString()}</option>)}</select></label>
            <button onClick={compareAudits} disabled={compareBusy || !compareIds.older || !compareIds.newer}>{compareBusy ? "Comparing…" : "Compare audits"}</button>
          </div>
          {comparison && <section className="comparisonPanel">
            <div className="rowBetween"><div><h3>Change summary</h3><p className="muted">{comparison.older.websiteUrl} · {new Date(comparison.older.startedAt).toLocaleDateString()} → {new Date(comparison.newer.startedAt).toLocaleDateString()}</p></div><button className="secondaryButton" onClick={() => setComparison(null)}>Clear comparison</button></div>
            <div className="comparisonStats"><div><small>Overall score</small><b>{fmt(comparison.older.overallScore)} → {fmt(comparison.newer.overallScore)} <span className="delta">{comparison.older.overallScore != null && comparison.newer.overallScore != null ? `${comparison.newer.overallScore - comparison.older.overallScore > 0 ? "+" : ""}${comparison.newer.overallScore - comparison.older.overallScore}` : "—"}</span></b></div><div><small>AI visibility</small><b>{fmt(comparison.older.aiVisibilityScore)} → {fmt(comparison.newer.aiVisibilityScore)} <span className="delta">{comparison.older.aiVisibilityScore != null && comparison.newer.aiVisibilityScore != null ? `${comparison.newer.aiVisibilityScore - comparison.older.aiVisibilityScore > 0 ? "+" : ""}${comparison.newer.aiVisibilityScore - comparison.older.aiVisibilityScore}` : "—"}</span></b></div><div><small>Pages crawled</small><b>{comparison.older.summary?.crawl?.coverage?.pagesFetched ?? "—"} → {comparison.newer.summary?.crawl?.coverage?.pagesFetched ?? "—"}</b></div><div><small>Issues added</small><b>{comparison.added.length}</b></div><div><small>No longer detected</small><b>{comparison.resolved.length}</b></div><div><small>Still detected</small><b>{comparison.unchanged.length}</b></div></div>
            <div className="tableWrap" tabIndex={0} role="region" aria-label="Audit score comparison table"><table><caption className="visuallyHidden">Score differences between selected audits</caption><thead><tr><th scope="col">Score category</th><th scope="col">Earlier</th><th scope="col">Later</th><th scope="col">Change</th></tr></thead><tbody>{[...new Set([...Object.keys(comparison.older.categoryScores || {}), ...Object.keys(comparison.newer.categoryScores || {})])].map((c) => { const before = c === "performance" ? scoreCategoryValue(comparison.older, c) : comparison.older.categoryScores?.[c], after = c === "performance" ? scoreCategoryValue(comparison.newer, c) : comparison.newer.categoryScores?.[c]; return <tr key={c}><th scope="row">{scoreCategoryLabel(c)}</th><td>{fmt(before)}</td><td>{fmt(after)}</td><td>{before != null && after != null ? `${after - before > 0 ? "+" : ""}${after - before}` : "—"}</td></tr>; })}</tbody></table></div>
            <div className="comparisonIssues"><div><b>New issues ({comparison.added.length})</b>{comparison.added.length ? <ul>{comparison.added.map((i) => <li key={i._id}>{i.title} <span className={`severity ${i.severity}`}>{i.severity}</span></li>)}</ul> : <p className="muted">No new issues found.</p>}</div><div><b>No longer detected ({comparison.resolved.length})</b>{comparison.resolved.length ? <ul>{comparison.resolved.map((i) => <li key={i._id}>{i.title}</li>)}</ul> : <p className="muted">No earlier issues were absent from the later scan.</p>}</div></div>
            {comparison.unchanged.length > 0 && <details className="comparisonStillDetected"><summary>Still detected in both audits ({comparison.unchanged.length})</summary><ul>{comparison.unchanged.map((item) => <li key={item._id}>{item.title}{item.affectedUrls?.length > 0 && <small>{item.affectedUrls.length} affected page{item.affectedUrls.length === 1 ? "" : "s"}</small>}</li>)}</ul></details>}
            {(comparison.verifiedFixed.length > 0 || comparison.stillDetectedFixed.length > 0) && <div className="verificationSummary"><b>Follow-up on items marked fixed in the earlier audit</b><p>{comparison.verifiedFixed.length} were not detected in this scan · {comparison.stillDetectedFixed.length} are still detected and may need another review.</p><small>“Not detected” is scan evidence, not proof of a complete fix. Confirm important changes manually.</small></div>}
            <p className="generatorNote">Scan results can vary with crawl coverage and website changes. “No longer detected” means the later audit did not report that finding.</p>
          </section>}
          {history.length === 0 ? (
            <div className="historyEmpty"><h3>Your audit history will appear here</h3><p>Run an audit to start tracking your website’s scores and findings over time.</p><button onClick={() => setAiSection("audit")}>Run an audit</button></div>
          ) : (
            <><div className="historyFilters"><input type="search" aria-label="Search websites in audit history" placeholder="Search websites" value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)}/><select aria-label="Filter history by website" value={historySite} onChange={(e) => setHistorySite(e.target.value)}><option value="all">All websites</option>{historySites.map(([host]) => <option key={host} value={host}>{host}</option>)}</select><select aria-label="Filter history by status" value={historyStatus} onChange={(e) => setHistoryStatus(e.target.value)}><option value="all">All statuses</option>{["completed","running","queued","failed"].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select><span className="muted">Showing {historyFiltered.length} of {history.length}</span></div>
            {historyFiltered.length === 0 ? <div className="emptyState">No saved audits match these filters.</div> : <div className="tableWrap" tabIndex={0} role="region" aria-label="Saved website audits table">
              <table>
                <caption className="visuallyHidden">Saved website audits</caption>
                <thead>
                  <tr>
                    <th scope="col">Website</th>
                    <th scope="col">Status</th>
                    <th scope="col">AI score</th>
                    <th scope="col">Overall</th>
                    <th scope="col">Started</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {historyFiltered.map((a) => (
                    <tr key={a.id}>
                      <th scope="row">{a.websiteUrl}</th>
                      <td>
                        <div>{a.status}</div>
                        {["queued", "running"].includes(a.status) && (
                          <small className="muted">
                            {a.progress?.percent ?? 0}% · {pretty(a.progress?.stage || "queued")}
                            <progress max="100" value={a.progress?.percent ?? 0} style={{ display: "block", width: 110, marginTop: 4 }} />
                          </small>
                        )}
                      </td>
                      <td>{fmt(a.aiVisibilityScore)}</td>
                      <td>{fmt(a.overallScore)}</td>
                      <td>
                        {a.startedAt
                          ? new Date(a.startedAt).toLocaleString()
                          : "—"}
                      </td>
                      <td>
                        <div className="historyActions">
                          <button
                            onClick={() => {
                              historyOpenScrollRef.current = true;
                              setError("");
                              setOpeningReport(true);
                              setTab("ai");
                              setAiSection("audit");
                              open(a.id);
                            }}
                          >
                            Open
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}</>
          )}
        </section>
      )}
      </>}
      {!showHome && <p className="auditDisclaimer muted">
        AI visibility scores are evidence-based heuristics, not guarantees of
        citations or ranking in ChatGPT, Gemini, Claude, Perplexity or other AI
        systems.
      </p>}
    </main>
    </>
  );
}
