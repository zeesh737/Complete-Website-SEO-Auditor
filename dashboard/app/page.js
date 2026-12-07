"use client";
import { useEffect, useRef, useState } from "react";
import { jsPDF } from "jspdf";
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
const copyrightHolder = "Zeeshan Khan";
const developerEmail = "Zeeshankhan737@gmail.com";
const portfolioUrl = "https://zeesh-portfolio.vercel.app/";
const copyrightNotice = () => `Copyright (c) ${new Date().getFullYear()} ${copyrightHolder}. All rights reserved.`;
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
function pageSpeedMarkdown(pageSpeed) {
  if (!pageSpeed) return "No PageSpeed results were saved for this audit.";
  return ["Google Lighthouse runs simulated lab tests. Scores range from 0 to 100; results can vary by device and network.", ...["mobile", "desktop"].map((device) => {
    const result = pageSpeed[device];
    const title = device === "mobile" ? "### Mobile" : "### Desktop";
    if (!result || result.status !== "tested") return `${title}\n\n${result?.reason || "No result was saved for this device profile."}`;
    const scores = Object.entries({ performance: "Performance", accessibility: "Accessibility", "best-practices": "Best practices", seo: "SEO" }).map(([key, label]) => {
      const score = result.scores?.[key];
      const grade = score == null ? "Not scored" : score >= 90 ? "Good" : score >= 50 ? "Needs improvement" : "Poor";
      return `- ${label}: ${score == null ? "Not scored" : `${score}/100`} (${grade})`;
    }).join("\n");
    const metrics = Object.entries(result.metrics || {}).map(([id, metric]) => `- ${metric.title || pretty(id)}: ${metric.displayValue || "Not available"}${metric.description ? ` — ${metric.description}` : ""}`).join("\n") || "- No measurements returned.";
    const fieldData = result.fieldExperience?.url || result.fieldExperience?.origin;
    const fieldMetrics = fieldData ? [`- Core Web Vitals assessment: ${pretty(fieldData.overallCategory || "not available")}`, ...Object.entries(fieldData.metrics || {}).map(([id, metric]) => `- ${pretty(id)}: ${formatCruxValue(id, metric.percentile)} (${pretty(metric.category || "unknown")})`)].join("\n") : "No CrUX field data was returned for this URL or origin.";
    const opportunities = (result.opportunities || []).map((item) => `- **${item.title || pretty(item.id)}:** ${item.description || "Review this Lighthouse improvement."}${item.displayValue ? ` (${item.displayValue})` : ""}${item.savingsMs ? ` · estimated ${Math.round(item.savingsMs)} ms potential savings` : ""}${item.savingsBytes ? ` · estimated ${Math.round(item.savingsBytes / 1024)} KB potential savings` : ""}${item.items?.length ? `\n${item.items.map((entry) => `  - ${entry.url || entry.label || "Affected resource"}${entry.wastedBytes ? ` · ${(entry.wastedBytes / 1024).toFixed(1)} KB potential savings` : ""}`).join("\n")}` : ""}`).join("\n") || "- No opportunities returned.";
    const auditChecks = Object.entries(result.categories || {}).map(([key, category]) => `### ${pretty(category.title || key)}\n\n${(category.auditRefs || []).map((ref) => `- ${ref.score == null ? "Informational" : `${Math.round(ref.score <= 1 ? ref.score * 100 : ref.score)}/100`} · ${ref.title || pretty(ref.id)}${ref.displayValue ? ` · ${ref.displayValue}` : ""}${ref.description ? ` — ${ref.description}` : ""}`).join("\n") || "No category checks were returned."}`).join("\n\n");
    const diagnostics = (result.diagnostics || []).map((item) => `- ${item.title || pretty(item.id)}${item.displayValue ? ` · ${item.displayValue}` : ""}${item.description ? ` — ${item.description}` : ""}`).join("\n") || "- No additional diagnostics returned.";
    const fieldScope = result.fieldExperience?.url ? "This URL" : result.fieldExperience?.origin ? "Origin data (URL-level data unavailable)" : "No eligible Chrome UX Report field data was returned";
    return `${title}\n\n- Tested page: ${result.finalUrl || result.requestedUrl || "Not available"}\n- Tested: ${result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "Date unavailable"}\n- Device profile: ${pretty(result.strategy || device)}\n- Lighthouse: ${result.lighthouseVersion || "Not available"}\n- Test browser: ${result.userAgent || "Not provided by PageSpeed"}\n\n**Category scores**\n\n${scores}\n\n**Real-user experience (Chrome UX Report)**\n\nData scope: ${fieldScope}; rolling 28-day period, 75th percentile.\n\n${fieldMetrics}\n\n**Performance measurements**\n\n${metrics}\n\n**Recommended improvements and affected resources**\n\n${opportunities}\n\n**Category checks**\n\n${auditChecks || "No category checks returned."}\n\n**Additional diagnostics**\n\n${diagnostics}`;
  })].join("\n\n");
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
function formatTechnicalSeoPdfSections(technical) {
  if (!technical) return [{ heading: "Technical SEO", lines: ["Technical SEO checks were not included in this audit."] }];
  const sections = [{ heading: "Technical SEO overview", lines: [
    `Links found: ${technical.links?.uniqueLinksFound ?? "—"} | checked: ${technical.links?.linksChecked ?? "—"}${technical.links?.truncated ? ` (bounded at ${technical.links.limit})` : ""}`,
    `Broken links: ${technical.links?.brokenLinks?.length ?? "—"} (${technical.links?.brokenInternal ?? 0} internal, ${technical.links?.brokenExternal ?? 0} external)`,
    `Redirect chains / loops: ${technical.links?.redirectChains?.length ?? "—"} | sitemap URLs: ${technical.sitemap?.urls ?? "—"} | sitemap orphans: ${technical.sitemap?.orphanPages?.length ?? "—"}`,
    `Social cards checked: ${technical.social?.pages?.length ?? "—"} | missing OG images: ${technical.social?.missingOpenGraphImageUrls?.length ?? "—"} | image problems: ${technical.social?.imageProblems?.length ?? "—"}`,
    `Internationalization: ${technical.international?.pagesWithHreflang ?? 0} pages with hreflang | ${technical.international?.findings?.length ?? 0} hreflang findings | ${technical.international?.paginationFindings?.length ?? 0} pagination findings`,
    `Security: ${technical.security?.pagesChecked ?? 0} pages checked | ${technical.security?.mixedContent?.length ?? 0} mixed-content resources | ${technical.security?.certificateExpiries?.length ?? 0} certificates inspected`,
    `Similar-content groups: ${technical.duplicateContent?.groups?.length ?? 0} (heuristic: ${technical.duplicateContent?.algorithm || "not specified"})`,
  ] }];
  const listSection = (heading, items, describe) => sections.push({ heading, lines: items?.length ? items.map(describe) : ["No issues were recorded in this category."] });
  listSection("Broken links", technical.links?.brokenLinks, (item) => `${item.httpStatus || "HTTP status unavailable"} · ${item.url} · found on ${item.sourceUrl || "source page unavailable"}${item.external ? " · external" : " · internal"}`);
  listSection("Redirect chains and loops", technical.links?.redirectChains, (item) => `${item.url}${item.redirectLoop ? " · redirect loop" : ""}${item.redirectError ? ` · ${item.redirectError}` : ""} · ${item.redirectChain?.map((hop) => `${hop.status} ${hop.url} → ${hop.location}`).join(" → ") || "No hop details"}`);
  listSection("Sitemap orphan pages", technical.sitemap?.orphanPages, (url) => String(url));
  listSection("Social preview metadata", technical.social?.pages, (item) => `${item.url} · OG title: ${item.ogTitle || "missing"} · OG description: ${item.ogDescription || "missing"} · OG image: ${item.image || "missing"} · X card: ${item.twitterCard || "missing"}${item.imageCheck?.reason ? ` · OG image check: ${item.imageCheck.reason}` : ""}${item.twitterImageCheck?.reason ? ` · X image check: ${item.twitterImageCheck.reason}` : ""}`);
    listSection("Internationalization and pagination findings", [...(technical.international?.findings || []), ...(technical.international?.paginationFindings || [])], (item) => `${pretty(item.type)} · ${item.sourceUrl || "source unavailable"}${item.targetUrl ? ` → ${item.targetUrl}` : item.href ? ` → ${item.href}` : ""}${item.language ? ` · ${item.language}` : ""}`);
  sections.push({ heading: "Unverified language alternates and x-default coverage", lines: [`Pages with hreflang but no x-default: ${(technical.international?.pagesWithoutXDefault || []).join(", ") || "None detected"}`, `Alternate targets not included in the crawl: ${(technical.international?.unverifiedAlternates || []).join(", ") || "None detected"}`] });
  const securityLines = [];
  for (const [header, details] of Object.entries(technical.security?.headers || {})) securityLines.push(`${header}: present on ${details.present ?? 0}; missing on ${details.missingUrls?.length ?? 0} applicable page(s)${details.missingUrls?.length ? ` — ${details.missingUrls.join(", ")}` : ""}`);
  for (const item of technical.security?.mixedContent || []) securityLines.push(`Mixed content · ${item.pageUrl} · ${item.url || item.src || item.href || JSON.stringify(item)}`);
  for (const item of technical.security?.certificateExpiries || []) securityLines.push(`TLS certificate · ${item.url} · expires ${item.expiresAt}${item.daysRemaining != null ? ` · ${item.daysRemaining} days remaining` : ""}`);
  if (technical.security?.certificatesNotInspected?.length) securityLines.push(`TLS certificates not inspected: ${technical.security.certificatesNotInspected.join(", ")}`);
  sections.push({ heading: "Security headers, mixed content and TLS", lines: securityLines.length ? securityLines : ["No security gaps or certificate data were recorded."] });
  listSection("Near-duplicate content groups", technical.duplicateContent?.groups, (group) => `${group.exact ? "Exact match" : `Similarity ${Math.round((group.similarity || 0) * 100)}%`} · ${(group.urls || []).join(" ↔ ")}`);
  listSection("Canonical issues", [...(technical.canonicalMismatches || []), ...(technical.invalidCanonicalUrls || []).map((url) => ({ url, type: "invalid canonical URL" }))], (item) => `${item.type || "Canonical mismatch"} · ${item.url}${item.canonical ? ` → ${item.canonical}` : ""}${item.canonicalChain ? " · canonical chain" : ""}`);
  return sections;
}
function formatSchemaPdfSections(schemas) {
  if (!schemas) return [{ heading: "Structured data review", lines: ["Structured data was not included in this audit."] }];
  const sections = [{ heading: "Structured data types", lines: Object.entries(schemas.types || {}).map(([type, result]) => `${type}: ${result.found ? `found on ${result.urls?.length || 0} page(s)` : "not found"}${result.urls?.length ? ` · ${result.urls.join(", ")}` : ""}`).concat(schemas.malformedJsonLdUrls?.length ? [`Malformed JSON-LD: ${schemas.malformedJsonLdUrls.join(", ")}`] : []) }];
  for (const item of schemas.propertyValidation || []) sections.push({ heading: `${item.type} property validation`, lines: [`Instances found: ${item.foundInstances} · complete required-property instances: ${item.completeInstances}`, `Required properties: ${(item.required || []).join(", ") || "None defined"}`, `Recommended properties: ${(item.recommended || []).join(", ") || "None defined"}`, `Missing required: ${(item.missingRequired || []).join(", ") || "None"}`, `Missing recommended: ${(item.missingRecommended || []).join(", ") || "None"}`, ...(item.pages || []).map((page) => `${page.url} · ${page.instances} instance(s) · missing required: ${page.missingRequired.join(", ") || "none"} · missing recommended: ${page.missingRecommended.join(", ") || "none"}`)] });
  return sections;
}
function formatAiResourcesPdfSections({ resources = [], bots = [], robots, sitemap }) {
  return [
    { heading: "AI crawler access", lines: bots.length ? bots.map((bot) => `${bot.userAgent}: ${bot.status}${bot.allowed == null ? "" : bot.allowed ? " · allowed" : " · disallowed"}${bot.reason ? ` · ${bot.reason}` : ""}`) : ["No AI crawler policies were recorded."] },
    { heading: "AI-readable resources", lines: resources.length ? resources.map((item) => `${item.path}: ${item.status}${item.found == null ? "" : item.found ? " · found" : " · missing"}${item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}${item.contentType ? ` · ${item.contentType}` : ""}${item.quality ? ` · ${item.quality.wordCount} words, ${item.quality.headingCount} headings, ${item.quality.uniqueLinkCount} unique links (${item.quality.internalLinkCount} internal)` : ""}${item.reason ? ` · ${item.reason}` : item.error ? ` · ${item.error}` : ""}`) : ["No AI-readable resource checks were recorded."] },
    { heading: "Robots and sitemap discovery", lines: [`robots.txt: ${robots?.status || "not tested"}${robots?.httpStatus ? ` · HTTP ${robots.httpStatus}` : ""}${robots?.error ? ` · ${robots.error}` : ""}`, ...(sitemap?.sitemaps || []).map((item) => `Sitemap ${item.url || item.loc || ""}: ${item.status || "discovered"}${item.urlCount != null ? ` · ${item.urlCount} URLs` : ""}`), ...(sitemap?.urls?.length ? [`Sitemap URL count: ${sitemap.urls.length}`] : [])] },
  ];
}
function formatCrawledPagesPdfSection(pages = []) {
  return { heading: "Crawled pages", lines: pages.length ? pages.map((page, index) => `${index + 1}. ${page.url} · HTTP ${page.statusCode || page.fetchStatus || "—"} · ${page.title || "No title"} · ${page.wordCount ?? "—"} words · ${page.internalLinks?.length ?? page.internalLinkCount ?? 0} internal links · canonical: ${page.canonical || "not declared"}${page.metaDescription ? ` · description: ${page.metaDescription}` : ""}${page.h1 ? ` · H1: ${Array.isArray(page.h1) ? page.h1.join(" / ") : page.h1}` : ""}`) : ["No page records were saved."] };
}
function auditEvidenceMarkdown(sections) {
  return sections.map((section) => `### ${section.heading}\n\n${section.lines.length ? section.lines.map((line) => `- ${String(line).replaceAll("\n", "\n  ")}`).join("\n") : "No details recorded."}`).join("\n\n");
}
function formatPageSpeedPdfSections(pageSpeed) {
  if (!pageSpeed || !Object.values(pageSpeed).some(Boolean)) return [{ heading: "PageSpeed Insights", lines: ["No PageSpeed results were saved for this audit."] }];
  const labels = { performance: "Performance", accessibility: "Accessibility", "best-practices": "Best Practices", seo: "SEO" };
  const sections = [{ heading: "PageSpeed Insights", lines: ["Google Lighthouse provides simulated lab tests for mobile and desktop. Scores range from 0 to 100; real visitor results can vary by device and network."] }];
  for (const device of ["mobile", "desktop"]) {
    const result = pageSpeed[device];
    const deviceLabel = device === "mobile" ? "Mobile" : "Desktop";
    if (!result || result.status !== "tested") {
      sections.push({ heading: `${deviceLabel} PageSpeed`, lines: [result?.reason || "No result was saved for this profile."] });
      continue;
    }
    const scoreLines = Object.entries(labels).map(([key, label]) => {
      const score = result.scores?.[key];
      const grade = score == null ? "Not scored" : score >= 90 ? "Good" : score >= 50 ? "Needs improvement" : "Poor";
      return `${label}: ${score == null ? "Not scored" : `${score}/100`} (${grade})`;
    });
    const metaLines = [
      `Page tested: ${result.finalUrl || result.requestedUrl || "Not available"}`,
      `Tested: ${result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "Date unavailable"}`,
      `Lighthouse version: ${result.lighthouseVersion || "Not available"}`,
      ...scoreLines,
    ];
    sections.push({ heading: `${deviceLabel} PageSpeed results`, lines: metaLines });
    const experience = result.fieldExperience?.url || result.fieldExperience?.origin;
    const experienceLines = experience
      ? [`Data scope: ${result.fieldExperience?.url ? "This URL" : "Origin (URL-level sample not available)"}`, `Core Web Vitals assessment: ${pretty(experience.overallCategory || "not available")}`, ...Object.entries(experience.metrics || {}).map(([id, metric]) => `${pretty(id)}: ${formatCruxValue(id, metric.percentile)} (${pretty(metric.category || "unknown")})`)]
      : ["No Chrome user-experience (CrUX) field data was available for this URL or origin. This is separate from the simulated Lighthouse lab results below."];
    sections.push({ heading: `${deviceLabel} real-user experience (CrUX)`, lines: experienceLines });
    const metrics = Object.entries(result.metrics || {}).map(([id, metric]) => {
      const title = metric.title || pretty(id).replace(/\b\w/g, (letter) => letter.toUpperCase());
      const score = metric.score == null ? "Diagnostic" : `Score ${metric.score}/100`;
      return `${title}: ${metric.displayValue || "Not available"} (${score})${metric.description ? ` - ${metric.description}` : ""}`;
    });
    sections.push({ heading: `${deviceLabel} performance measurements`, lines: metrics.length ? metrics : ["No performance measurements were returned."] });
    const opportunities = (result.opportunities || []).map((item) => {
      const savings = [item.savingsMs ? `${(item.savingsMs / 1000).toFixed(2)} seconds` : "", item.savingsBytes ? `${(item.savingsBytes / 1024).toFixed(1)} KB` : ""].filter(Boolean).join("; ");
      const resources = (item.items || []).map((entry) => `${entry.url || entry.label || "Resource"}${entry.wastedBytes ? ` (${(entry.wastedBytes / 1024).toFixed(1)} KB potential savings)` : ""}`);
      return [`${item.title || pretty(item.id)}${item.displayValue ? ` - ${item.displayValue}` : ""}`, item.description, savings ? `Estimated potential savings: ${savings}` : "", ...resources].filter(Boolean).join("\n");
    });
    sections.push({ heading: `${deviceLabel} opportunities to improve`, lines: opportunities.length ? opportunities : ["No improvement opportunities were returned."] });
    const diagnostics = (result.diagnostics || []).map((item) => `${item.title || pretty(item.id)}${item.displayValue ? ` - ${item.displayValue}` : ""}${item.score == null ? "" : ` (Score ${item.score}/100)`}${item.description ? `\n${item.description}` : ""}`);
    sections.push({ heading: `${deviceLabel} diagnostics`, lines: diagnostics.length ? diagnostics : ["No diagnostics were returned."] });
    const auditChecks = Object.entries(result.categories || {}).flatMap(([key, category]) => (category.auditRefs || []).map((ref) => `${category.title || pretty(key)} · ${ref.score == null ? "Informational" : `Score ${Math.round(ref.score <= 1 ? ref.score * 100 : ref.score)}/100`}: ${ref.title || pretty(ref.id)}${ref.displayValue ? ` · ${ref.displayValue}` : ""}${ref.description ? `\n${ref.description}` : ""}`));
    sections.push({ heading: `${deviceLabel} Lighthouse category checks`, lines: auditChecks.length ? auditChecks : ["No individual category checks were returned."] });
    if (result.previewImage) sections.push({ heading: `${deviceLabel} page preview`, lines: ["Page screenshot captured during the Lighthouse run."], imageData: result.previewImage });
  }
  return sections;
}
function formatCruxValue(id, value) {
  if (value == null) return "Not available";
  if (id.includes("CUMULATIVE_LAYOUT_SHIFT")) return (Number(value) / 1000).toFixed(3);
  if (id.endsWith("_MS")) return Number(value) >= 1000 ? `${(Number(value) / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
  return String(value);
}
function downloadPdfReport({ title, subtitle, sections, filename, clientDetails = [], scoreValue, scoreLabel = "Score" }) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 46;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const width = pageWidth - margin * 2;
  const right = pageWidth - margin;
  let y = 0;
  const safe = (value) => String(value ?? "—")
    .replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[’‘]/g, "'")
    .replace(/→/g, "->").replace(/•/g, "-").replace(/\u00a0/g, " ")
    .replace(/[^\x20-\x7E\n]/g, "");
  const textLines = (value, size, maxWidth) => {
    pdf.setFontSize(size);
    return pdf.splitTextToSize(safe(value), maxWidth);
  };
  const drawHeader = (firstPage = false) => {
    if (firstPage) {
      pdf.setFillColor(24, 62, 45);
      pdf.rect(0, 0, pageWidth, 142, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(176, 215, 190);
      pdf.text("WEBSITE DISCOVERY & ACCESSIBILITY", margin, 27);
      pdf.setFontSize(22);
      pdf.setTextColor(255, 255, 255);
      const titleLines = textLines(title, 22, scoreValue == null ? width : width - 90);
      pdf.text(titleLines, margin, 57);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(220, 235, 224);
      const subtitleLines = textLines(subtitle, 9, scoreValue == null ? width : width - 90).slice(0, 2);
      pdf.text(subtitleLines, margin, 68 + titleLines.length * 24);
      if (scoreValue != null) {
        const cx = right - 34, cy = 61;
        pdf.setFillColor(255, 255, 255);
        pdf.circle(cx, cy, 28, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(16);
        pdf.setTextColor(24, 62, 45);
        pdf.text(String(scoreValue), cx, cy + 5, { align: "center" });
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(6.5);
        pdf.setTextColor(220, 235, 224);
        pdf.text(safe(scoreLabel).toUpperCase(), cx, 106, { align: "center" });
      }
      y = 157;
      if (clientDetails.length) {
        const rowHeight = 40;
        const rows = Math.ceil(clientDetails.length / 2);
        const cardHeight = rows * rowHeight + 18;
        pdf.setFillColor(244, 248, 245);
        pdf.setDrawColor(222, 233, 224);
        pdf.roundedRect(margin, y, width, cardHeight, 9, 9, "FD");
        clientDetails.forEach(([label, value], index) => {
          const col = index % 2;
          const row = Math.floor(index / 2);
          const x = margin + 14 + col * (width / 2);
          const top = y + 17 + row * rowHeight;
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(7);
          pdf.setTextColor(93, 116, 101);
          pdf.text(safe(label).toUpperCase(), x, top);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(9);
          pdf.setTextColor(31, 55, 41);
          const valueLines = textLines(value, 9, width / 2 - 34).slice(0, 2);
          pdf.text(valueLines, x, top + 13);
        });
        y += cardHeight + 10;
      }
    } else {
      y = 48;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(57, 114, 90);
      pdf.text(safe(title).toUpperCase(), margin, 27);
      pdf.setDrawColor(222, 233, 224);
      pdf.line(margin, 36, right, 36);
    }
  };
  drawHeader(true);
  const newPageIfNeeded = (height) => {
    if (y + height > pageHeight - 48) {
      pdf.addPage();
      drawHeader(false);
    }
  };
  const paragraph = (value, options = {}) => {
    const { size = 9, indent = 0, color = [52, 64, 84], gap = 4, font = "normal" } = options;
    pdf.setFont("helvetica", font);
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    const lines = pdf.splitTextToSize(safe(value), width - indent);
    const lineHeight = size * 1.42;
    while (lines.length) {
      newPageIfNeeded(lineHeight + gap);
      const available = Math.max(1, Math.floor((pageHeight - 48 - y) / lineHeight));
      const chunk = lines.splice(0, available);
      pdf.text(chunk, margin + indent, y);
      y += chunk.length * lineHeight + (lines.length ? 0 : gap);
    }
  };

  for (const section of sections) {
    newPageIfNeeded(35);
    y += 7;
    pdf.setFillColor(238, 245, 239);
    pdf.roundedRect(margin, y - 11, width, 22, 5, 5, "F");
    pdf.setFillColor(47, 130, 91);
    pdf.roundedRect(margin, y - 11, 3, 22, 1, 1, "F");
    paragraph(section.heading, { size: 10, indent: 10, color: [31, 74, 49], font: "bold", gap: 7 });
    for (const line of section.lines || []) paragraph(line, { indent: 8, gap: 4 });
    if (section.imageData) {
      try {
        const props = pdf.getImageProperties(section.imageData);
        const imageWidth = Math.min(width - 16, 320);
        const imageHeight = Math.min(190, imageWidth * props.height / props.width);
        newPageIfNeeded(imageHeight + 12);
        const imageType = String(section.imageData).startsWith("data:image/png") ? "PNG" : "JPEG";
        pdf.addImage(section.imageData, imageType, margin + 8, y, imageWidth, imageHeight, undefined, "FAST");
        y += imageHeight + 10;
      } catch { paragraph("The Lighthouse page preview could not be embedded in this PDF.", { indent: 8, color: [100, 110, 104] }); }
    }
  }

  const pages = pdf.internal.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setDrawColor(222, 233, 224);
    pdf.line(margin, pageHeight - 36, right, pageHeight - 36);
    pdf.setFontSize(8);
    pdf.setTextColor(111, 132, 117);
    pdf.text(copyrightNotice(), margin, pageHeight - 22);
    pdf.text(`${page} / ${pages}`, right, pageHeight - 22, { align: "right" });
    pdf.setFontSize(7);
    pdf.text(`E-mail: ${developerEmail}`, margin, pageHeight - 10);
    pdf.link(margin, pageHeight - 18, pdf.getTextWidth(`E-mail: ${developerEmail}`), 10, { url: `mailto:${developerEmail}` });
    const portfolioLabel = `Portfolio: ${portfolioUrl}`;
    pdf.text(portfolioLabel, right, pageHeight - 10, { align: "right" });
    pdf.link(right - pdf.getTextWidth(portfolioLabel), pageHeight - 18, pdf.getTextWidth(portfolioLabel), 10, { url: portfolioUrl });
  }
  pdf.save(filename);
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
    <div className="card">
      <div className="muted">{label}</div>
      <div className="metric">{value ?? "—"}</div>
      {detail && <small className="muted">{detail}</small>}
    </div>
  );
}
function compactPageSpeedResult(result) {
  if (!result) return null;
  return {
    status: result.status,
    strategy: result.strategy,
    requestedUrl: result.requestedUrl,
    finalUrl: result.finalUrl,
    fetchTime: result.fetchTime,
    lighthouseVersion: result.lighthouseVersion,
    userAgent: result.userAgent,
    fieldExperience: result.fieldExperience || null,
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
    pageSpeed: accessibility ? null : Object.fromEntries(["mobile", "desktop"].map((device) => [device, compactPageSpeedResult(report.summary?.pagespeed?.[device])])),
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
function makeShareUrl(token) {
  return `${window.location.origin}${window.location.pathname}#client-report=s_${token}`;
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
  const [error, setError] = useState("");
  async function copyLink() {
    setError("");
    try {
      const clientReport = compactReport(report);
      const encodedSize = () => new Blob([JSON.stringify(clientReport)]).size;
      if (encodedSize() > 7_500_000) {
        for (const device of ["mobile", "desktop"]) if (clientReport.pageSpeed?.[device]) delete clientReport.pageSpeed[device].previewImage;
        for (const finding of clientReport.findings || []) if (finding.visualReference?.data) finding.visualReference = { ...finding.visualReference, data: undefined, omittedForShareSize: true };
      }
      if (encodedSize() > 7_800_000) throw new Error("This report exceeds the expanded secure sharing limit. Download the JSON report to retain every detail.");
      const shared = await call("/api/public-reports", { method: "POST", body: JSON.stringify({ report: clientReport }) });
      const link = makeShareUrl(shared.token);
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch (err) { setError(err.message || "Could not copy the report link."); }
  }
  return <span className="shareReportControl"><button type="button" className="secondaryButton" title="Anyone with the link can view its included audit data." aria-label="Copy client report link. Anyone with the link can view its included audit data." onClick={copyLink}>{copied ? "Link copied" : "Copy client report link"}</button><small>Anyone with the link can view its included audit data.</small>{error && <span role="alert">{error}</span>}</span>;
}
function ClientReportView({ report }) {
  const accessibility = report.type === "accessibility";
  const scoreRows = accessibility ? [["Accessibility", report.scores?.accessibility]] : [["AI visibility", report.scores?.aiVisibility], ["Overall", report.scores?.overall]];
  const pageIssues = (report.pages || []).map((page) => ({ ...page, findings: (report.findings || []).filter((finding) => (finding.urls || []).some((url) => url === page.url)) }));
  const findings = prioritizedFindings(report.findings || []);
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
      {!accessibility && report.renderingCheck?.status === "tested" && <RenderingCheckPanel data={report.renderingCheck} />}
      {!accessibility && <ClientAiSeoDetails report={report} />}
      {accessibility && <ClientAccessibilityDetails report={report} />}
      <section className="card clientReportActions"><div className="clientReportSectionHeading"><div><p className="eyebrow">ACTION PLAN</p><h2>Recommended next steps</h2><p>Findings are ordered by severity. Start at the top, then verify your changes.</p></div><span>{report.findings?.length || 0} finding{report.findings?.length === 1 ? "" : "s"}</span></div>{findings.length ? findings.map((finding,i)=><article className="recommendation clientReportFinding" key={`${finding.title}-${i}`}><div className="rowBetween"><h3>{i+1}. {finding.title}</h3><span className={`severity ${finding.severity}`}>{pretty(finding.severity)}</span></div><p>{finding.description || "The audit identified an item to review."}</p><p className="clientReportSeverityMeaning">{severityMeaning(finding.severity)}</p><div className="clientReportFindingMeta"><span>Status: {pretty(finding.status || "open")}</span>{finding.effort && <span>Effort: {pretty(finding.effort)}</span>}{finding.impact && <span>Expected impact: {pretty(finding.impact)}</span>}{finding.wcag && <span>{finding.wcag}</span>}</div>{finding.recommendation && <p><b>Suggested change:</b> {finding.recommendation}</p>}{finding.implementationSteps?.length > 0 && <div><b>Steps to take</b><ol>{finding.implementationSteps.map((step,index)=><li key={index}>{step}</li>)}</ol></div>}{finding.code && <details className="clientReportCode"><summary>View example code{finding.language ? ` (${finding.language})` : ""}</summary><pre><code>{finding.code}</code></pre></details>}{finding.verification && <p><b>How to verify:</b> {finding.verification}</p>}{finding.nodes?.length > 0 && <details className="clientReportCode"><summary>View affected elements ({finding.nodeCount ?? finding.nodes.length})</summary><ul>{finding.nodes.map((node,nodeIndex)=><li key={`${node.selector || "node"}-${nodeIndex}`}><b>{node.selector || "Selector unavailable"}</b>{node.explanation && <p>{node.explanation}</p>}{node.html && <pre><code>{node.html}</code></pre>}</li>)}</ul></details>}{finding.visualReference?.data && <figure className="clientFindingVisual"><img src={`data:${finding.visualReference.mimeType || "image/jpeg"};base64,${finding.visualReference.data}`} alt={`Highlighted affected element: ${finding.visualReference.selector || finding.title}`} /><figcaption>{finding.visualReference.note || "Affected element highlighted in the page preview."}</figcaption></figure>}</article>) : <div className="clientReportEmpty"><b>No automated findings were recorded.</b><p>Review the score context and audit scope below; a clean automated scan is not a guarantee that every issue was detected.</p></div>}{(report.findings?.length || 0) > findings.length && <p className="clientReportMoreFindings">Showing the {findings.length} highest-priority findings of {report.findings.length}. The downloadable report contains the full audit record.</p>}</section>
      {pageIssues.length > 0 && <section className="card"><div className="clientReportSectionHeading"><div><p className="eyebrow">CRAWL COVERAGE</p><h2>Pages reviewed</h2><p>Pages fetched by the website crawler and any findings associated with them.</p></div><span>{pageIssues.length} page{pageIssues.length === 1 ? "" : "s"}</span></div><div className="tableWrap"><table><thead><tr><th>Page</th><th>HTTP status</th><th>Words</th><th>Page signals</th><th>Findings</th></tr></thead><tbody>{pageIssues.map((page,i)=><tr key={`${page.url}-${i}`}><td><a href={page.url} target="_blank" rel="noreferrer">{page.title || page.url}</a><small>{page.url}</small></td><td>{page.statusCode ?? "—"}</td><td>{page.wordCount ?? "—"}</td><td>{page.metaDescription && <small>Description: {page.metaDescription}</small>}{page.canonical && <small>Canonical: {page.canonical}</small>}{page.language && <small>Language: {page.language}</small>}{page.structuredDataTypes?.length > 0 && <small>Structured data: {page.structuredDataTypes.join(", ")}</small>}{page.hreflang?.length > 0 && <small>Language alternates: {page.hreflang.length}</small>}</td><td>{page.findings.length ? page.findings.map((f)=>f.title).join(" · ") : "No page-specific findings recorded"}</td></tr>)}</tbody></table></div></section>}
      <section className="clientReportLimitations"><b>Scope and limitations</b><p>{report.limitations}</p><p>This report reflects the pages and checks available when the audit ran. Re-test after making changes; consider manual review for accessibility and real-user performance.</p></section><footer className="clientReportFooter"><span>{report.copyright?.notice || copyrightNotice()} · Developed by {copyrightHolder}</span><a href={`mailto:${developerEmail}`}>E-mail · {developerEmail}</a><a href={portfolioUrl} target="_blank" rel="noopener noreferrer">Portfolio · {portfolioUrl}</a></footer>
    </main>
  );
}
function ClientAccessibilityDetails({ report }) {
  const checks = report.accessibilityChecks || [];
  const headless = report.accessibilityHeadless;
  return <section className="card clientAuditEvidence"><div className="clientReportSectionHeading"><div><p className="eyebrow">ACCESSIBILITY TEST DETAILS</p><h2>How this page was checked</h2><p>Automated accessibility results from the selected device profile and any rendered-browser checks.</p></div><span>{report.accessibilityStrategy ? pretty(report.accessibilityStrategy) : "Page audit"}</span></div>
    <div className="clientAuditSummaryGrid"><article><small>Audit engine</small><b>{report.accessibilityEngine || "Automated checks"}</b></article><article><small>Checks passed</small><b>{report.passedChecks ?? "—"}</b></article><article><small>Checks tested</small><b>{report.testedChecks ?? "—"}</b></article><article><small>Findings</small><b>{report.findings?.length || 0}</b></article></div>
    {headless && <details className="clientPageSpeedDetails"><summary>Rendered browser, keyboard and viewport checks <span>{(headless.viewportChecks || []).length}</span></summary><p>These are browser-assisted checks for a rendered page. Keyboard focus visibility includes heuristic results and should be confirmed manually.</p><p><b>Browser engine:</b> {headless.engine || "Not available"} · <b>Final page:</b> {headless.finalUrl || report.websiteUrl}</p><p><b>Focusable controls:</b> {headless.keyboard?.focusableCount ?? "Not recorded"} · <b>Modal detected:</b> {headless.keyboard?.modalDetected == null ? "Not recorded" : headless.keyboard.modalDetected ? "Yes" : "No"} · <b>Skip link:</b> {headless.skipLinkDetected == null ? "Not recorded" : headless.skipLinkDetected ? "Detected" : "Not detected"}</p><div className="tableWrap"><table><thead><tr><th>Viewport width</th><th>Horizontal overflow</th></tr></thead><tbody>{(headless.viewportChecks || []).map((item,index)=><tr key={`${item.width}-${index}`}><td>{item.width}px</td><td>{item.overflowPx > 0 ? `${item.overflowPx}px detected` : "None detected"}</td></tr>)}</tbody></table></div>{headless.keyboard?.tabSequence?.length > 0 && <p><b>Sampled keyboard sequence:</b> {formatTabSequence(headless.keyboard.tabSequence)}</p>}</details>}
    <details className="clientPageSpeedDetails"><summary>Automated check results <span>{checks.length}</span></summary><div className="tableWrap"><table><thead><tr><th>Result</th><th>Check</th><th>Details</th></tr></thead><tbody>{checks.map((check,index)=><tr key={`${check.id || check.title}-${index}`}><td>{pretty(check.status || (check.passed ? "passed" : "review"))}</td><td>{check.title || check.id || "Check"}{check.wcagCriterion && <small>WCAG {check.wcagCriterion.id} · Level {check.wcagCriterion.level}</small>}</td><td>{check.description || check.displayValue || "—"}{check.helpUrl && <small><a href={check.helpUrl} target="_blank" rel="noreferrer">Official guidance</a></small>}</td></tr>)}</tbody></table></div></details>
  </section>;
}
function ClientAiSeoDetails({ report }) {
  const auditArea = (label, data, count) => <details className="clientPageSpeedDetails" key={label}><summary>{label}<span>{count}</span></summary><pre className="clientEvidenceJson">{JSON.stringify(data ?? {}, null, 2)}</pre></details>;
  const checks = report.aiChecks || [];
  const schemas = report.schemas;
  const technical = report.technicalSeo;
  const crawl = report.crawl;
  const coverage = crawl?.coverage || {};
  const validation = schemas?.propertyValidation || [];
  const schemaRows = Object.entries(schemas?.types || {});
  const checkedTechnical = [technical?.links?.status, technical?.sitemap?.status, technical?.social?.status, technical?.international?.status, technical?.security?.status, technical?.duplicateContent?.status].filter((status) => status === "tested").length;
  return <section className="card clientAuditEvidence"><div className="clientReportSectionHeading"><div><p className="eyebrow">AUDIT EVIDENCE</p><h2>What was checked</h2><p>Detailed results from crawler, AI-readiness, structured-data and technical SEO checks.</p></div><span>{checks.length} AI checks · {checkedTechnical} technical areas</span></div>
    <div className="clientAuditSummaryGrid"><article><small>Pages attempted</small><b>{coverage.attempted ?? "—"}</b></article><article><small>Pages successfully fetched</small><b>{coverage.pagesFetched ?? report.pages?.length ?? 0}</b></article><article><small>AI checks tested</small><b>{checks.filter((item) => item.tested).length} / {checks.length}</b></article><article><small>Technical areas tested</small><b>{checkedTechnical} / 6</b></article></div>
    <details className="clientPageSpeedDetails"><summary>AI visibility checks <span>{checks.length}</span></summary>{checks.length ? <div className="tableWrap"><table><thead><tr><th>Result</th><th>Check</th><th>Evidence and next step</th></tr></thead><tbody>{checks.map((check,index)=><tr key={`${check.name || check.id}-${index}`}><td>{!check.tested ? "Not tested" : check.passed ? "Pass" : "Review"}</td><td>{check.name || check.id}</td><td>{check.description || ""}{check.recommendation && <small>Suggested action: {check.recommendation}</small>}{check.evidence && <pre className="clientEvidenceJson">{JSON.stringify(check.evidence, null, 2)}</pre>}</td></tr>)}</tbody></table></div> : <p>No individual AI checks were saved.</p>}</details>
    <details className="clientPageSpeedDetails"><summary>AI crawler and resource access <span>{(report.aiCrawlerPolicies || []).length + (report.aiResources || []).length}</span></summary><h4>Crawler policies</h4><div className="tableWrap"><table><thead><tr><th>Crawler</th><th>Result</th><th>Details</th></tr></thead><tbody>{(report.aiCrawlerPolicies || []).map((bot,index)=><tr key={`${bot.userAgent}-${index}`}><td>{bot.userAgent}</td><td>{bot.status}{bot.allowed == null ? "" : bot.allowed ? " · allowed" : " · disallowed"}</td><td>{bot.reason || bot.path || "Checked against the published robots.txt rules."}</td></tr>)}</tbody></table></div><h4>AI-readable resources</h4><div className="tableWrap"><table><thead><tr><th>Resource</th><th>Result</th><th>Content and quality signals</th></tr></thead><tbody>{(report.aiResources || []).map((item,index)=><tr key={`${item.path}-${index}`}><td>{item.path}</td><td>{item.status}{item.found == null ? "" : item.found ? " · found" : " · missing"}{item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}</td><td>{item.reason || item.error || item.contentType || ""}{item.quality && <small>{item.quality.wordCount} words · {item.quality.headingCount} headings · {item.quality.uniqueLinkCount} unique links · {item.quality.internalLinkCount} internal links</small>}{item.quality?.linkExamples?.length > 0 && <small>Example links: {item.quality.linkExamples.join(", ")}</small>}</td></tr>)}</tbody></table></div>{report.robots && <p><b>robots.txt:</b> {report.robots.status}{report.robots.httpStatus ? ` · HTTP ${report.robots.httpStatus}` : ""}{report.robots.error ? ` · ${report.robots.error}` : ""}</p>}</details>
    {report.robots?.text && <details className="clientPageSpeedDetails"><summary>Published robots.txt rules</summary><pre className="clientEvidenceJson">{report.robots.text}</pre></details>}
    {report.sitemaps && <details className="clientPageSpeedDetails"><summary>Sitemap discovery and listed URLs <span>{report.sitemaps.urls?.length || 0}</span></summary><p>Discovered sitemap files: {report.sitemaps.sitemaps?.length || 0} · Listed URLs: {report.sitemaps.urls?.length || 0}</p><ul>{(report.sitemaps.sitemaps || []).map((item,index)=><li key={`${item.url}-${index}`}>{item.url} · {item.type || "sitemap"} · HTTP {item.httpStatus || "—"} · {item.entries ?? 0} entries</li>)}</ul><details className="clientPageSpeedDetails"><summary>Show sitemap URLs ({report.sitemaps.urls?.length || 0})</summary><ul>{(report.sitemaps.urls || []).map((url,index)=><li key={`${url}-${index}`}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul></details></details>}
    <details className="clientPageSpeedDetails"><summary>Entity signals and independent brand references <span>{report.externalMentions?.results?.length || 0} references</span></summary><p>Entity signals are heuristic observations from crawled page content. External references are results from the configured search provider; they are not a complete web-wide link index.</p>{report.contentEntity && <div className="clientAuditSummaryGrid"><article><small>Pages analyzed</small><b>{report.contentEntity.pagesAnalyzed ?? "—"}</b></article><article><small>Average words per page</small><b>{report.contentEntity.meanWordCount ?? "—"}</b></article><article><small>Brand phrase</small><b>{report.contentEntity.brandToken || "—"}</b></article><article><small>Titles using brand</small><b>{report.contentEntity.titlesContainingBrand ?? "—"}</b></article></div>}{report.externalMentions?.status === "tested" ? <p>Search source: {report.externalMentions.provider || "Configured provider"} · Query: {report.externalMentions.query || "—"} · Results: {report.externalMentions.totalResults ?? report.externalMentions.results?.length ?? 0}</p> : <p>External reference search: {report.externalMentions?.reason || report.externalMentions?.error || "Not tested"}</p>}<div className="clientPageSpeedDetailList">{(report.externalMentions?.results || []).map((item,index)=><article key={`${item.url}-${index}`}><b>{item.title || "External reference"}</b><p><a href={item.url} target="_blank" rel="noreferrer">{item.url}</a></p><p>{item.snippet || "No summary returned."}</p>{item.score != null && <small>Provider relevance: {item.score}</small>}</article>)}</div></details>
    <details className="clientPageSpeedDetails"><summary>Fetched pages and crawl errors <span>{report.crawl?.coverage?.attempted ?? report.crawl?.attemptedUrls ?? 0} attempted · {report.crawl?.errors?.length || 0} errors</span></summary><ul>{(report.pages || []).map((page,index)=><li key={`${page.url}-${index}`}>{page.url} · HTTP {page.statusCode ?? "—"}</li>)}</ul>{report.crawl?.errors?.length > 0 && <pre className="clientEvidenceJson">{JSON.stringify(report.crawl.errors, null, 2)}</pre>}</details>
    <details className="clientPageSpeedDetails"><summary>Structured data and property checks <span>{schemaRows.filter(([,value])=>value.found).length} types · {validation.length} validations</span></summary><p>Schema is detected from the pages that were crawled. Property checks compare fields against this tool’s required and recommended guidance; they are not a Google rich-results validation result.</p><div className="tableWrap"><table><thead><tr><th>Schema type</th><th>Detected</th><th>Pages</th></tr></thead><tbody>{schemaRows.map(([type,value])=><tr key={type}><td>{type}</td><td>{value.found ? "Found" : "Not found"}</td><td>{value.urls?.length ? value.urls.map((url)=><small key={url}>{url}</small>) : "—"}</td></tr>)}</tbody></table></div>{validation.map((item)=><article className="clientSchemaValidation" key={item.type}><h4>{item.type} properties</h4><p>{item.foundInstances} instances found · {item.completeInstances} with all required properties</p><p><b>Missing required:</b> {item.missingRequired?.join(", ") || "None detected"}</p><p><b>Missing recommended:</b> {item.missingRecommended?.join(", ") || "None detected"}</p>{item.pages?.map((page)=><small key={page.url}>{page.url} · {page.instances} instance(s) · missing required: {page.missingRequired.join(", ") || "none"} · missing recommended: {page.missingRecommended.join(", ") || "none"}</small>)}</article>)}{schemas?.malformedJsonLdUrls?.length > 0 && <p>Malformed JSON-LD found on: {schemas.malformedJsonLdUrls.join(", ")}</p>}</details>
    {technical && <details className="clientPageSpeedDetails"><summary>Technical SEO findings and evidence <span>{checkedTechnical} areas checked</span></summary><p>Automated checks are bounded by the crawl and probe limits shown below. Empty result lists mean no issue was found in the tested sample.</p>{auditArea("Links and redirects", technical.links, technical.links?.linksChecked ?? 0)}{auditArea("Sitemap and orphan pages", technical.sitemap, technical.sitemap?.orphanPages?.length ?? 0)}{auditArea("Social cards and image checks", technical.social, technical.social?.pages?.length ?? 0)}{auditArea("Internationalization and pagination", technical.international, (technical.international?.findings?.length || 0) + (technical.international?.paginationFindings?.length || 0))}{auditArea("Security headers, mixed content and TLS", technical.security, technical.security?.pagesChecked ?? 0)}{auditArea("Duplicate content and canonical URLs", { duplicateContent: technical.duplicateContent, canonicalMismatches: technical.canonicalMismatches, invalidCanonicalUrls: technical.invalidCanonicalUrls }, technical.duplicateContent?.groups?.length ?? 0)}</details>}
    {crawl?.errors?.length > 0 && <details className="clientPageSpeedDetails"><summary>Crawl errors <span>{crawl.errors.length}</span></summary><pre className="clientEvidenceJson">{JSON.stringify(crawl.errors, null, 2)}</pre></details>}
  </section>;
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
      className={`status ${v === "healthy" || v === "ok" ? "good" : v === "degraded" ? "warn" : "bad"}`}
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
  return <div className="trendChartWrap"><svg className="trendChart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="AI visibility and overall score trend over completed audits">
    {[0, 25, 50, 75, 100].map((value) => <g key={value}><line x1={pad.left} x2={width - pad.right} y1={y(value)} y2={y(value)} className="chartGridline"/><text x={pad.left - 8} y={y(value) + 4} textAnchor="end" className="chartAxisLabel">{value}</text></g>)}
    <path d={line("overallScore")} className="chartLine chartOverall"/><path d={line("aiVisibilityScore")} className="chartLine chartAi"/>
    {rows.map((a, i) => <g key={a.id}><title>{new Date(a.startedAt).toLocaleDateString()} · Overall {a.overallScore ?? "not tested"} · AI {a.aiVisibilityScore ?? "not tested"}</title>{a.overallScore != null && <circle cx={x(i)} cy={y(a.overallScore)} r="4" className="chartDot chartOverallDot"/>}{a.aiVisibilityScore != null && <circle cx={x(i)} cy={y(a.aiVisibilityScore)} r="4" className="chartDot chartAiDot"/>}</g>)}
    {rows.map((a, i) => <text key={`${a.id}-date`} x={x(i)} y={height - 6} textAnchor="middle" className="chartAxisLabel">{new Date(a.startedAt).toLocaleDateString(undefined, {month:"short",day:"numeric"})}</text>)}
  </svg><div className="trendLegend"><span><i className="legendAi"/>AI visibility</span><span><i className="legendOverall"/>Overall</span><small>{rows.length} completed audit{rows.length === 1 ? "" : "s"}</small></div></div>;
}
function fieldMetricState(category) {
  const value = String(category || "").toUpperCase();
  return value === "FAST" ? "good" : value === "AVERAGE" ? "warn" : value === "SLOW" ? "bad" : "neutral";
}
function fieldMetricName(id) {
  return ({ LARGEST_CONTENTFUL_PAINT_MS: "Largest Contentful Paint (LCP)", INTERACTION_TO_NEXT_PAINT: "Interaction to Next Paint (INP)", CUMULATIVE_LAYOUT_SHIFT_SCORE: "Cumulative Layout Shift (CLS)", FIRST_CONTENTFUL_PAINT_MS: "First Contentful Paint (FCP)", EXPERIMENTAL_TIME_TO_FIRST_BYTE: "Time to First Byte (TTFB)" })[id] || pretty(id).replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function PageSpeedPanel({ data }) {
  const [device, setDevice] = useState("mobile");
  const [previewImage, setPreviewImage] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const result = data?.[device];
  useEffect(() => {
    setPreviewImage(result?.previewImage || null);
    const url = result?.finalUrl || result?.requestedUrl;
    if (!result || result.status !== "tested" || result.previewImage || !url) return;
    let cancelled = false;
    setPreviewLoading(true);
    call("/api/pagespeed-preview", { method: "POST", body: JSON.stringify({ url, strategy: device }) })
      .then((response) => { if (!cancelled) setPreviewImage(response.previewImage || null); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setPreviewLoading(false); });
    return () => { cancelled = true; };
  }, [device, result?.previewImage, result?.finalUrl, result?.requestedUrl, result?.status]);
  const categories = [["performance", "Performance"], ["accessibility", "Accessibility"], ["best-practices", "Best Practices"], ["seo", "SEO"]];
  const metricLabels = { "first-contentful-paint": "First Contentful Paint", "largest-contentful-paint": "Largest Contentful Paint", "speed-index": "Speed Index", "total-blocking-time": "Total Blocking Time", "cumulative-layout-shift": "Cumulative Layout Shift", "interaction-to-next-paint": "Interaction to Next Paint", "server-response-time": "Server Response Time" };
  if (!data) return null;
  const field = result?.fieldExperience?.url || result?.fieldExperience?.origin || null;
  const fieldMetricOrder = ["LARGEST_CONTENTFUL_PAINT_MS", "INTERACTION_TO_NEXT_PAINT", "CUMULATIVE_LAYOUT_SHIFT_SCORE", "FIRST_CONTENTFUL_PAINT_MS", "EXPERIMENTAL_TIME_TO_FIRST_BYTE"];
  const fieldMetrics = field ? fieldMetricOrder.filter((id) => field.metrics?.[id]).map((id) => [id, field.metrics[id]]) : [];
  const performance = result?.scores?.performance;
  if (!result || result.status !== "tested") return (
    <section className="card pageSpeedSection lighthouseReport">
      <div className="psiBrand"><img className="psiBrandMark" src="/pagespeed/favicon_48.png" alt="" aria-hidden="true" /> PageSpeed Insights</div>
      <div className="psiUnavailableReport"><h2>PageSpeed results aren’t available yet</h2><p>{result?.reason || result?.error || "Run an audit to retrieve mobile and desktop Lighthouse results."}</p></div>
    </section>
  );
  return (
    <section className="card pageSpeedSection lighthouseReport">
      <div className="psiBrand"><img className="psiBrandMark" src="/pagespeed/favicon_48.png" alt="" aria-hidden="true" /> PageSpeed Insights <a href="https://developers.google.com/speed/docs/insights/v5/about" target="_blank" rel="noreferrer">About these results</a></div>
      <div className="psiReportHead"><div><p className="eyebrow">LIGHTHOUSE REPORT</p><h2>Report from {result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "this audit"}</h2><a className="psiReportUrl" href={result.finalUrl || result.requestedUrl} target="_blank" rel="noreferrer">{result.finalUrl || result.requestedUrl}</a></div><div className="deviceSwitch" role="group" aria-label="PageSpeed device"><button type="button" aria-pressed={device === "mobile"} className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")}>▯ Mobile</button><button type="button" aria-pressed={device === "desktop"} className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")}>▭ Desktop</button></div></div>
      <div className="psiReportBody">
        <section className="psiFieldSection">
          <div className="psiSectionTitle psiFieldTitle"><span className="psiSectionIcon"><img src="/pagespeed/icon-field.svg" alt="" aria-hidden="true" /></span><div><h3>Discover what your real users are experiencing</h3></div></div>
          {field ? <div className="psiFieldCard"><div className="psiFieldAssessment"><span className={`psiFieldPulse ${fieldMetricState(field.overallCategory)}`} aria-hidden="true"><svg viewBox="0 0 32 20"><path d="M1 10h5l3-7 5 14 4-11 3 6h10" /></svg></span><b>Core Web Vitals Assessment: <span className={fieldMetricState(field.overallCategory)}>{String(field.overallCategory || "").toUpperCase() === "FAST" ? "Passed" : String(field.overallCategory || "").toUpperCase() === "AVERAGE" ? "Needs improvement" : String(field.overallCategory || "").toUpperCase() === "SLOW" ? "Failed" : "Not available"}</span></b><small>Measured at the 75th percentile (p75).</small></div><div className="psiFieldMetricGrid">{fieldMetrics.slice(0, 3).map(([id, metric]) => <div className="psiFieldMetric" key={id}><div className="psiFieldMetricHead"><span><i className={fieldMetricState(metric.category)} />{fieldMetricName(id)}</span><strong className={fieldMetricState(metric.category)}>{formatCruxValue(id, metric.percentile)}</strong></div><div className="psiThresholdTrack" aria-hidden="true"><i className={fieldMetricState(metric.category)} /></div></div>)}</div>{fieldMetrics.length > 3 && <div className="psiFieldOther"><p>OTHER NOTABLE METRICS</p><div className="psiFieldMetricGrid">{fieldMetrics.slice(3).map(([id, metric]) => <div className="psiFieldMetric" key={id}><div className="psiFieldMetricHead"><span><i className={fieldMetricState(metric.category)} />{fieldMetricName(id)}</span><strong className={fieldMetricState(metric.category)}>{formatCruxValue(id, metric.percentile)}</strong></div><div className="psiThresholdTrack" aria-hidden="true"><i className={fieldMetricState(metric.category)} /></div></div>)}</div></div>}<div className="psiFieldFoot"><span><i>▦</i>Latest 28-day period <a href="https://developer.chrome.com/docs/crux" target="_blank" rel="noreferrer">(history)</a></span><span><i>◴</i>Full visit durations</span><span><i>▣</i>Various {device} devices</span><span><i>⌁</i>Various network connections</span><span><i>♧</i>Many samples <a href="https://chromeuxreport.google.com/" target="_blank" rel="noreferrer">(Chrome UX Report)</a></span><span><i>◉</i>All Chrome versions</span></div></div> : <div className="psiFieldEmpty"><b>No real-user field data is available for this page yet.</b><span>Chrome UX Report needs enough eligible visits. The Lighthouse lab test below is still available.</span></div>}
        </section>
        <div className="psiSectionTitle psiLabTitle"><span className="psiSectionIcon"><img src="/pagespeed/icon-lab.svg" alt="" aria-hidden="true" /></span><div><h3>Diagnose performance issues</h3><p>Controlled Lighthouse lab results for the selected device profile.</p></div><span className="psiLabTag">LAB TEST · {device.toUpperCase()}</span></div>
        <section className="psiLabReport">
          <div className="psiScoreStrip">{categories.map(([key, label]) => { const value = result.scores?.[key]; return <div key={key} className="psiMiniScore"><div className={`psiMiniGauge ${scoreTone(value)}`} style={{ "--score-angle": `${Math.max(0, Math.min(100, Number(value) || 0)) * 3.6}deg` }}><span>{value ?? "—"}</span></div><b>{label}</b></div>; })}</div>
          <div className="psiPerformanceHero"><div className="psiPerformanceScore"><div className={`psiLargeGauge ${scoreTone(performance)}`} style={{ "--score-angle": `${Math.max(0, Math.min(100, Number(performance) || 0)) * 3.6}deg` }}><span>{performance ?? "—"}</span></div><h3>Performance</h3><p>Lab scores are estimates and can vary between runs. A higher score generally means a better experience.</p><div className="psiLegend"><span><i className="bad" />0–49</span><span><i className="warn" />50–89</span><span><i className="good" />90–100</span></div></div><div className={`psiPreviewCard psiPreview${device === "mobile" ? "Mobile" : "Desktop"}`}>{previewImage ? <img className="psiPreviewImage" src={previewImage} alt={`Lighthouse screenshot of ${domainOf(result.finalUrl || result.requestedUrl) || "the audited page"}`} /> : <div className="psiPreviewMissing"><span>{previewLoading ? "CAPTURING PAGE PREVIEW" : "PAGE PREVIEW"}</span><b>{previewLoading ? "Loading preview…" : "Preview unavailable"}</b>{!previewLoading && <a href={result.finalUrl || result.requestedUrl} target="_blank" rel="noreferrer">Open audited page ↗</a>}</div>}</div></div>
          <div className="psiLabMeta"><span>◷ Captured {result.fetchTime ? new Date(result.fetchTime).toLocaleString() : "during this audit"}</span><span>▣ {device === "mobile" ? "Emulated mobile" : "Desktop"} with Lighthouse {result.lighthouseVersion || "version unavailable"}</span><span>◉ Single-page lab session</span><span>⌁ Simulated test conditions</span></div>
          <div className="psiSubheading"><div><h3>Performance metrics</h3><p className="muted">Measurements from the simulated page load.</p></div></div>
          <div className="psiMetricRows">{Object.entries(result.metrics || {}).map(([id, metric]) => <div className="psiMetricRow" key={id}><span className={`psiMetricDot ${scoreTone(metric.score)}`} /><div><b>{metricLabels[id] || metric.title || pretty(id)}</b><small>{metric.description}</small></div><strong className={scoreTone(metric.score)}>{metric.displayValue || "Not available"}</strong></div>)}</div>
          <div className="psiLabFootnote">Lab measurements are collected under simulated conditions. Real-user field data, when available above, reflects visitors over a longer period.</div>
          <div className="psiSubheading"><div><h3>Insights</h3><p className="muted">Potential improvements identified by Lighthouse. Savings are estimates, not guarantees.</p></div><span className="countBadge">{result.opportunities?.length || 0} insights</span></div>
          {result.opportunities?.length ? <div className="psiOpportunityList">{result.opportunities.map((item) => <details className="psiOpportunity" key={item.id}><summary><span className={`opportunityMark ${scoreTone(item.score)}`}>{item.score < 0.5 ? "▲" : "▪"}</span><span className="opportunityTitle"><b>{item.title}</b><small>{item.displayValue || "Review recommended"}</small></span><span className="opportunitySavings">{item.savingsMs ? `Save ~${(item.savingsMs / 1000).toFixed(2)} s` : item.savingsBytes ? `Save ~${(item.savingsBytes / 1024).toFixed(0)} KiB` : "Review"}</span><span className="expandMark">⌄</span></summary><div className="opportunityBody"><p>{item.description}</p>{item.items?.length > 0 && <ul>{item.items.map((entry, index) => <li key={index}>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.url}</a> : entry.label || "Affected resource"} {entry.wastedBytes ? `· ${(entry.wastedBytes / 1024).toFixed(1)} KiB potential savings` : ""}</li>)}</ul>}</div></details>)}</div> : <p className="emptyState">No performance insights were flagged for this device profile.</p>}
          <div className="psiSubheading"><div><h3>Category audit details</h3><p className="muted">Open a category to review its individual Lighthouse checks.</p></div></div>
          <div className="psiCategoryAuditGroups">{categories.map(([key,label]) => { const category = result.categories?.[key]; const refs = category?.auditRefs || []; return <details className="psiCategoryAudit" key={key}><summary><span className={`psiCategoryAuditDot ${scoreTone(category?.score)}`} /><b>{label}</b><span>{category?.score == null ? "Not scored" : `${category.score}/100`}</span><small>{refs.length} checks</small></summary><p>{category?.description || `Individual ${label.toLowerCase()} checks returned by Lighthouse.`}</p>{refs.length ? <div className="psiCategoryAuditList">{refs.map((ref,index) => <article key={`${ref.id}-${index}`}><span className={`psiAuditStatus ${ref.score == null ? "neutral" : ref.score >= 100 ? "good" : "bad"}`}>{ref.score == null ? "Info" : ref.score >= 100 ? "Pass" : "Review"}</span><div><b>{ref.title || pretty(ref.id)}</b>{ref.displayValue && <strong>{ref.displayValue}</strong>}<small>{ref.description}</small></div></article>)}</div> : <p>No individual checks were returned for this category.</p>}</details>; })}</div>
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
  const pages = data.social?.pages?.length ? data.social.pages : crawledPages
    .filter((page) => page.fetchStatus === "success")
    .map((page) => ({
      url: page.url,
      title: page.social?.ogTitle || page.title || "",
      description: page.social?.ogDescription || page.metaDescription || "",
      serpTitle: page.title || "",
      serpDescription: page.metaDescription || "",
      image: page.social?.ogImage || null,
      siteName: page.social?.ogSiteName || domainOf(page.url),
      ogTitle: page.social?.ogTitle || null,
      ogDescription: page.social?.ogDescription || null,
      twitterCard: page.social?.twitterCard || null,
      twitterTitle: page.social?.twitterTitle || null,
      twitterDescription: page.social?.twitterDescription || null,
      twitterImage: page.social?.twitterImage || null,
      imageCheck: { previewUrl: page.social?.ogImage || null },
      twitterImageCheck: { previewUrl: page.social?.twitterImage || page.social?.ogImage || null },
    }));
  const preview = pages[Math.min(selectedPreview, Math.max(0, pages.length - 1))];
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
    { title: `Canonical issues (${(data.canonicalMismatches?.length || 0) + (data.invalidCanonicalUrls?.length || 0)})`, values: [...(data.canonicalMismatches || []), ...(data.invalidCanonicalUrls || []).map((url) => ({ url, canonical: "Invalid canonical URL" }))], render: (item) => `${item.url} → ${item.canonical}` },
  ];
  return <section className="card technicalSeoPanel">
    <div className="rowBetween"><div><p className="eyebrow">CRAWL INTELLIGENCE</p><h2>Technical SEO & social previews</h2><p className="muted">Link health, sitemap coverage, international annotations, response security, and duplicate-content signals.</p></div><span className="countBadge">{data.links?.linksChecked || 0} links checked</span></div>
    <div className="grid technicalSeoMetrics">
      <Metric label="Broken links" value={data.links?.brokenLinks?.length ?? "—"} detail={`${data.links?.brokenInternal ?? 0} internal · ${data.links?.brokenExternal ?? 0} external · ${data.links?.linksChecked ?? 0} checked`} />
      <Metric label="Redirect chains" value={data.links?.redirectChains?.length ?? "—"} detail={`${data.links?.redirects?.length ?? 0} links redirect${data.links?.truncated ? " · probe limit reached" : ""}`} />
      <Metric label="Sitemap orphans" value={data.sitemap?.orphanPages?.length ?? "—"} detail={`${data.sitemap?.urls ?? 0} sitemap URLs compared`} />
      <Metric label="Hreflang findings" value={(data.international?.findings?.length ?? 0) + (data.international?.paginationFindings?.length ?? 0)} detail={`${data.international?.pagesWithHreflang ?? 0} pages declare alternates`} />
      <Metric label="Mixed content" value={data.security?.mixedContent?.length ?? "—"} detail={`${data.security?.pagesChecked ?? 0} page responses checked`} />
      <Metric label="Near-duplicate pairs" value={data.duplicateContent?.groups?.length ?? "—"} detail={`${data.duplicateContent?.pagesCompared ?? 0} pages compared`} />
    </div>
    <div className="socialPreviewBlock"><div className="rowBetween"><div><h3>Search & social card preview</h3><p className="muted">Preview uses the crawled page metadata; it is not a live rendering from Google, LinkedIn, or X.</p></div>{pages.length > 1 && <select aria-label="Choose a page preview" value={selectedPreview} onChange={(event) => setSelectedPreview(Number(event.target.value))}>{pages.map((page, index) => <option value={index} key={page.url}>{page.url}</option>)}</select>}</div>
      {preview ? <div className="socialPreviewGrid">
        <article className="serpPreview"><small>GOOGLE SEARCH RESULT PREVIEW</small><div className="serpUrl">{preview.url}</div><h4>{preview.serpTitle || "Page title not set"}</h4><p>{preview.serpDescription || "Meta description not set"}</p></article>
        <article className="sharePreview"><small>OPEN GRAPH / LINKEDIN</small>{preview.imageCheck?.previewUrl && <img src={preview.imageCheck.previewUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div><b>{preview.ogTitle || preview.title || "Open Graph title missing"}</b><p>{preview.ogDescription || preview.description || "Open Graph description missing"}</p><small>{preview.siteName}</small></div></article>
        <article className="sharePreview xPreview"><small>X CARD</small>{(preview.twitterImageCheck?.previewUrl || preview.imageCheck?.previewUrl) && <img src={preview.twitterImageCheck?.previewUrl || preview.imageCheck?.previewUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>}<div><b>{preview.twitterTitle || preview.ogTitle || preview.title || "Twitter title missing"}</b><p>{preview.twitterDescription || preview.ogDescription || preview.description || "Twitter description missing"}</p><small>{preview.twitterCard || "twitter:card not set"}</small></div></article>
      </div> : <div className="emptyState">No crawled pages are available for metadata previews.</div>}
    </div>
    <div className="technicalSeoDetails">{details.map((section) => <details key={section.title}><summary>{section.title}</summary>{section.values.length ? <ul>{section.values.slice(0, 30).map((item, index) => <li key={index}>{section.render(item)}</li>)}</ul> : <p className="muted">No issues were recorded for this check.</p>}</details>)}</div>
    <p className="accessibilityLimitations">Automated link and similarity checks are bounded and heuristic. Similarity may reflect shared templates; confirm canonical decisions and language behavior before changing pages.</p>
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

function AccessibilityAuditPanel({ onViewHistory }) {
  const [pageUrl, setPageUrl] = useState("");
  const [strategy, setStrategy] = useState("mobile");
  const [includeHeadless, setIncludeHeadless] = useState(false);
  const [result, setResult] = useState(null);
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
        body: JSON.stringify({ url: pageUrl, strategy, includeHeadless, ownerName: name }),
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

  function downloadAccessibilityPdf() {
    if (!result) return;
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
        ...(result.headless ? [{ heading: "Rendered browser, keyboard and responsive checks", lines: [`Browser engine: ${result.headless.engine || "Not available"}`, `Final URL: ${result.headless.finalUrl || result.finalUrl || result.requestedUrl || "—"}`, `Focusable controls: ${result.headless.keyboard?.focusableCount ?? "Not recorded"}`, `Keyboard tab sample: ${formatTabSequence(result.headless.keyboard?.tabSequence || []) || "Not recorded"}`, `Dialog detected: ${result.headless.keyboard?.modalDetected == null ? "Not recorded" : result.headless.keyboard.modalDetected ? "Yes" : "No"}`, `Skip link detected: ${result.headless.skipLinkDetected == null ? "Not recorded" : result.headless.skipLinkDetected ? "Yes" : "No"}`, ...(result.headless.viewportChecks || []).map((item) => `Viewport ${item.width}px: ${item.overflowPx > 0 ? `${item.overflowPx}px horizontal overflow` : "no horizontal overflow detected"}`)] }] : []),
        { heading: "Recommended starting points", lines: prioritizedFindings(result.findings || [], 5).map((finding, index) => `${index + 1}. ${pretty(finding.severity)} - ${finding.title || finding.id}: ${finding.codeSuggestion?.note || finding.description || "Review the affected elements and apply an appropriate fix."}`).concat(result.findings?.length ? [] : ["No automated findings were recorded. Continue with manual keyboard and assistive-technology review."]) },
        { heading: "How to use this report", lines: ["Start with critical and high severity findings. Use each affected selector to locate the relevant component, then adapt the suggested code to the page.", "Re-run the scan after publishing changes. Also test keyboard navigation and screen-reader behavior; automated checks cannot confirm every WCAG requirement."] },
        ...(result.limitations ? [{ heading: "Scope and limitations", lines: [result.limitations] }] : []),
        { heading: "Accessibility findings", lines: findings.length ? [] : ["No automated findings were recorded."] },
        ...findings,
        ...(checks.length ? [{ heading: "Automated checks", lines: [] }, ...checks] : []),
      ],
    });
  }

  function downloadAccessibilityReport(format) {
    if (!result) return;
    const report = { reportVersion: 1, generatedAt: new Date().toISOString(), copyright: copyrightMetadata(), reportGuide: accessibilityReportGuide(result.score, result.passedChecks, result.testedChecks), suggestedStartingPoints: prioritizedFindings(result.findings || [], 8).map(({ title, id, severity, description, codeSuggestion, wcagCriterion, helpUrl }) => ({ title: title || id, severity, description, suggestedFix: codeSuggestion?.note, exampleCode: codeSuggestion?.code, wcagCriterion, helpUrl })), audit: result };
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
      contents = `# Page Accessibility Audit\n\n**Page:** ${result.finalUrl || result.requestedUrl || pageUrl}  \n**Completed:** ${new Date(result.createdAt || Date.now()).toLocaleString()}  \n**Engine:** ${result.engine || "Automated accessibility checks"}  \n**Device profile:** ${pretty(result.strategy || strategy)}\n\n## Executive summary\n\n${accessibilityScoreExplanation(result.score, result.passedChecks, result.testedChecks)}\n\n## What to do first\n\n${startingPoints}\n\n## Findings and suggested fixes\n\n${findings || "No automated findings were recorded."}\n\n## Automated checks\n\n${checks || "No individual checks were recorded."}\n\n## Rendered browser, keyboard and viewport checks\n\n${headlessDetails}\n\n## How to use this report\n\n1. Start with critical and high severity findings.\n2. Use the affected selector to locate the component; adapt the example code to your page.\n3. Re-run the scan, then manually test keyboard navigation and screen-reader behavior.\n\n## Scope and limitations\n\n${result.limitations || "Automated checks detect only a subset of accessibility issues and do not establish full WCAG conformance."}\n`;
      mime = "text/markdown;charset=utf-8";
      extension = "md";
    } else {
      contents = JSON.stringify(report, null, 2);
      mime = "application/json;charset=utf-8";
      extension = "json";
    }
    if (format === "markdown") contents += `\n\n${exportFooterMarkdown()}\n`;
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
      <section className="card">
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
                <small id="headless-check-description">Check the JavaScript-rendered page with axe, sample keyboard focus, and look for horizontal overflow at narrow screen sizes.</small>
              </span>
            </label>
          </div>
          <button disabled={busy || !pageUrl.trim()}>{busy ? "Checking page…" : "Run accessibility audit"}</button>
        </form>
        {showNamePrompt && <NamePrompt initialName={visitorName} onContinue={continueWithName} onCancel={() => setShowNamePrompt(false)} />}
        {busy && <p className="muted" role="status">Lighthouse can take up to a minute on a cold start. Keep this page open while the check runs.</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {result && <>
        <section className="card accessibilitySummary">
          <div className="sectionHeading"><div><p className="eyebrow">AUTOMATED RESULTS</p><h2>{result.status === "tested" ? "Accessibility results" : "Limited document scan"}</h2><p className="muted">{result.finalUrl || result.requestedUrl} · {result.engine}</p></div>
          <div className="accessibilityResultTools"><div className="accessibilityReportActions"><button type="button" className="secondaryButton" onClick={downloadAccessibilityPdf}>Export PDF</button><button type="button" className="secondaryButton" onClick={() => downloadAccessibilityReport("markdown")}>Download report</button><button type="button" className="secondaryButton" onClick={() => downloadAccessibilityReport("json")}>Export JSON</button><ShareReportButton report={{...result,type:"accessibility"}}/><button type="button" className="secondaryButton" onClick={onViewHistory}>View history</button></div>{result.score != null && <div className={`psiGauge ${scoreTone(result.score)}`} style={{"--score-angle": `${Math.max(0, Math.min(100, Number(result.score) || 0)) * 3.6}deg`}}><span>{result.score}</span></div>}</div>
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
      contents = `# Page Accessibility Audit\n\n**Page:** ${selected.finalUrl || selected.requestedUrl}  \n**Completed:** ${new Date(selected.createdAt || Date.now()).toLocaleString()}  \n**Engine:** ${selected.engine || "Automated accessibility checks"}  \n**Device profile:** ${pretty(selected.strategy)}\n\n## Executive summary\n\n${accessibilityScoreExplanation(selected.score, selected.passedChecks, selected.testedChecks)}\n\n## What to do first\n\n${startingPoints}\n\n## Findings and suggested fixes\n\n${findings || "No automated findings were recorded."}\n\n## Automated checks\n\n${checks || "No individual checks were recorded."}\n\n## Rendered browser, keyboard and viewport checks\n\n${selected.headless ? `- Browser engine: ${selected.headless.engine || "Not available"}\n- Final URL: ${selected.headless.finalUrl || selected.finalUrl || selected.requestedUrl}\n- Focusable controls: ${selected.headless.keyboard?.focusableCount ?? "Not recorded"}\n- Keyboard tab sample: ${formatTabSequence(selected.headless.keyboard?.tabSequence || []) || "Not recorded"}\n- Skip link: ${selected.headless.skipLinkDetected == null ? "Not recorded" : selected.headless.skipLinkDetected ? "Detected" : "Not detected"}\n${(selected.headless.viewportChecks || []).map((item) => `- Viewport ${item.width}px: ${item.overflowPx > 0 ? `${item.overflowPx}px horizontal overflow` : "no horizontal overflow detected"}`).join("\n")}` : "No rendered-browser run was saved for this audit."}\n\n## How to use this report\n\n1. Start with critical and high severity findings.\n2. Use affected selectors to locate the component and adapt example code to your page.\n3. Re-run the scan, then manually test keyboard navigation and screen-reader behavior.\n\n## Scope and limitations\n\n${selected.limitations || "Automated checks detect only a subset of accessibility issues and do not establish full WCAG conformance."}\n`;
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
          <div className="tableWrap accessibilityHistoryTable">
            <table>
              <thead><tr><th>Page</th><th>Audited</th><th>Device</th><th>Score</th><th>Issues</th><th></th></tr></thead>
              <tbody>{audits.map((audit) => <tr key={audit.id}>
                <td><a href={audit.finalUrl || audit.requestedUrl} target="_blank" rel="noreferrer">{audit.requestedUrl}</a><small>{audit.engine}</small></td>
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
        <div className="rowBetween accessibilityHistoryReportHeader"><div><p className="eyebrow">SAVED REPORT</p><h2>Accessibility findings</h2><p className="muted">{selected.requestedUrl} · {new Date(selected.createdAt).toLocaleString()}</p></div><div className="accessibilityHistoryActions"><button type="button" className="secondaryButton" onClick={downloadSelectedAccessibilityPdf}>Export PDF</button><button type="button" className="secondaryButton" onClick={() => downloadSelectedAccessibilityReport("markdown")}>Download report</button><button type="button" className="secondaryButton" onClick={() => downloadSelectedAccessibilityReport("json")}>Export JSON</button><ShareReportButton report={{...selected,type:"accessibility"}}/><button type="button" className="secondaryButton" onClick={() => setSelected(null)}>Close report</button></div></div>
        <div className="grid">
          <Metric label="Accessibility score" value={selected.score == null ? 'Not scored' : `${selected.score}/100`} detail={selected.engine} />
          <Metric label="Checks passed" value={selected.passedChecks ?? 0} detail={`${selected.testedChecks ?? 0} checks tested`} />
          <Metric label="Issues found" value={selected.failedChecks ?? selected.findings?.length ?? 0} detail={pretty(selected.strategy)} />
        </div>
        {selected.reason && <p className="warnText">Lighthouse note: {selected.reason}</p>}
        <p className="accessibilityLimitations">{selected.limitations}</p>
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

export default function Home() {
  const [url, setUrl] = useState(""),
    [history, setHistory] = useState([]),
    [audit, setAudit] = useState(null),
    [pages, setPages] = useState([]),
    [issues, setIssues] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [tab, setTab] = useState("ai");
  const [showHome, setShowHome] = useState(true);
  const [visitorName, setVisitorName] = useState("");
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [heroLens, setHeroLens] = useState("discovery");
  const [aiSection, setAiSection] = useState("audit");
  const [accessibilitySection, setAccessibilitySection] = useState("page");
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
  const [sharedReport, setSharedReport] = useState(null);
  const [sharedReportError, setSharedReportError] = useState("");
  const pollTimerRef = useRef(null);
  const pollFailuresRef = useRef(0);
  async function historyLoad() {
    try {
      setHistory(await call("/api/audits"));
    } catch (e) {
      setError(e.message);
    }
  }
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
        historyLoad();
      } else {
        setBusy(true);
        if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = window.setTimeout(() => open(id), 3500);
      }
    } catch (e) {
      // Remote instances can briefly return 502/503 while the API wakes
      // or is busy. Keep the audit attached and retry instead of abandoning it.
      if (e.status && e.status < 500) {
        setError(e.message);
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
    try {
      const updated = await call(`/api/audits/${audit.id}/issues/${issue._id}`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      setIssues((current) => current.map((item) => item._id === updated._id ? updated : item));
    } catch (e) { setError(e.message); }
  }
  function downloadAuditReport(format) {
    if (!audit) return;
    const report = {
      reportVersion: 1,
      generatedAt: new Date().toISOString(),
      copyright: copyrightMetadata(),
      reportGuide: aiReportGuide(),
      suggestedStartingPoints: prioritizedFindings(issues, 8).map(({ title, severity, category, description, recommendation, implementationSteps, verification }) => ({ title, severity, category, description, recommendation, implementationSteps, verification })),
      audit: { ...audit, summary: { ...audit.summary, aiVisibility: withoutUnavailableRenderingCheck(audit.summary?.aiVisibility), renderingDiff: audit.summary?.renderingDiff?.status === "tested" ? audit.summary.renderingDiff : null } },
      issues,
      pages,
    };
    let contents, mime, extension;
    if (format === "markdown") {
      const aiReport = withoutUnavailableRenderingCheck(audit.summary?.aiVisibility);
      const checks = aiReport.checks || [];
      const technical = audit.summary?.technicalSeo;
      const categories = Object.entries(audit.categoryScores || {}).map(([name, score]) => `| ${pretty(name).replace(/\b\w/g, (letter) => letter.toUpperCase())} | ${fmt(score)} |`).join("\n");
      const checkRows = checks.map((check) => `| ${check.tested ? (check.passed ? "Pass" : "Needs attention") : "Not tested"} | ${check.name || check.id} | ${[check.description, check.recommendation, ...formatPdfEvidence(check.evidence)].filter(Boolean).join(" ").replaceAll("|", "\\|")} |`).join("\n");
      const priorityRows = prioritizedFindings(issues, 5).map((item, index) => `${index + 1}. **${item.title}** (${pretty(item.severity)}): ${item.recommendation || item.description || "Review this finding and the affected pages."}${item.verification ? `\n   - Verify: ${item.verification}` : ""}`).join("\n") || "No findings were recorded. Review crawl coverage and re-run the audit after major site changes.";
      const issueRows = prioritizedFindings(issues).map((item) => `### ${item.title}\n\n- Priority: ${pretty(item.severity)}\n- Status: ${pretty(item.status || "open")}\n- Area: ${pretty(item.category)}\n\n${item.description || "The audit identified an item to review."}\n\n**Suggested change:** ${item.recommendation || "Review the evidence and update the affected page or template."}${item.implementationSteps?.length ? `\n\n**Steps:**\n${item.implementationSteps.map((step) => `- ${step}`).join("\n")}` : ""}${item.verification ? `\n\n**How to verify:** ${item.verification}` : ""}\n\n**Evidence:** ${formatPdfEvidence(item.evidence).join("; ") || "See the JSON export for the complete evidence object."}`).join("\n\n");
      const completeEvidenceSections = [
        ...formatTechnicalSeoPdfSections(technical),
        ...formatSchemaPdfSections(audit.summary?.schemas),
        ...formatAiResourcesPdfSections({ resources: audit.summary?.aiResources, bots: audit.summary?.aiCrawlers, robots: audit.summary?.robots, sitemap: audit.summary?.sitemaps }),
        { heading: "Entity signals and independent brand references", lines: [JSON.stringify(audit.summary?.contentEntity || {}, null, 2), JSON.stringify(audit.summary?.externalMentions || {}, null, 2)] },
        { heading: "Crawl errors", lines: (audit.summary?.crawl?.errors || []).map((item) => `${item.status || "Crawl error"} · ${item.url}${item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}${item.finalUrl ? ` · ${item.finalUrl}` : ""}`).concat(audit.summary?.crawl?.errors?.length ? [] : ["No crawl errors were recorded."]) },
        formatCrawledPagesPdfSection(pages),
      ];
      const crawledPageDetails = pages.map((page, index) => `### ${index + 1}. ${page.title || page.url}\n\n- URL: ${page.url}\n- HTTP: ${page.statusCode || page.fetchStatus || "—"}\n- Word count: ${page.wordCount ?? "—"}\n- Meta description: ${page.metaDescription || "Not set"}\n- Canonical: ${page.canonical || "Not set"}\n- Headings: ${Object.entries(page.headings || {}).map(([level, values]) => `${level.toUpperCase()}: ${(values || []).join(" / ") || "none"}`).join("; ")}\n- Internal links found: ${page.internalLinks?.length ?? 0}\n- Structured data types: ${schemaTypeNames(page.structuredData || []).join(", ") || "None detected"}`).join("\n\n");
      contents = `# Website AI Visibility & SEO Audit\n\n**Website:** ${audit.websiteUrl}  \n**Completed:** ${new Date(audit.completedAt || audit.startedAt).toLocaleString()}  \n**Pages fetched:** ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length}\n\n## Executive summary\n\n${aiScoreExplanation(audit.summary?.aiVisibilityScore)} The overall score (${fmt(audit.overallScore)}) combines tested categories; checks that could not be tested are excluded rather than counted as passes.\n\n**AI check coverage:** ${aiReport.testedChecks ?? 0} of ${aiReport.totalChecks ?? 0} checks tested (${aiReport.coveragePercent ?? 0}%). Coverage is useful context: a score based on fewer tested checks has less evidence behind it.\n\n## What to do first\n\n${priorityRows}\n\n## Category scores\n\nEach score summarizes the signals tested in that area. “Not Tested” means the audit did not have enough evidence to score it.\n\n| Category | Score |\n|---|---:|\n${categories || "| No category scores | — |"}\n\n## Page speed and user experience\n\n${pageSpeedMarkdown(audit.summary?.pagespeed)}\n\n${audit.summary?.renderingDiff?.status === "tested" ? `## JavaScript rendering check\n\n${renderingCheckMarkdown(audit.summary.renderingDiff)}\n\n` : ""}## Technical SEO overview\n\n- Links checked: ${technical?.links?.linksChecked ?? "Not tested"}\n- Broken links: ${technical?.links?.brokenLinks?.length ?? "Not tested"}\n- Redirect loops/chains: ${technical?.links?.redirectChains?.length ?? "Not tested"}\n- Sitemap pages not found through internal links: ${technical?.sitemap?.orphanPages?.length ?? "Not tested"}\n- International language-tag issues: ${technical?.international?.findings?.length ?? "Not tested"}\n- Insecure resources on secure pages: ${technical?.security?.mixedContent?.length ?? "Not tested"}\n- Similar-content groups: ${technical?.duplicateContent?.groups?.length ?? "Not tested"}\n\n## AI visibility checks\n\n| Result | Check | What was found / what to review |\n|---|---|---|\n${checkRows || "| — | No checks returned | — |"}\n\n## Findings and implementation notes\n\n${issueRows || "No findings were recorded."}\n\n## Crawl coverage\n\n- Pages attempted: ${audit.summary?.crawl?.coverage?.attempted ?? "Not available"}\n- Pages fetched: ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length}\n- Crawl limit reached: ${audit.summary?.crawl?.coverage?.capReached == null ? "Not available" : audit.summary.crawl.coverage.capReached ? "Yes" : "No"}\n\n## Complete audit evidence\n\n${auditEvidenceMarkdown(completeEvidenceSections)}\n\n## Crawled page details\n\n${crawledPageDetails || "No crawled page details were saved."}\n\n## How to use this report\n\n1. Start with critical and high-priority findings, then address medium and low items.\n2. Update the affected page or shared template and review code examples before publishing.\n3. Re-run the audit and compare the evidence. Test accessibility manually and remember PageSpeed lab scores vary by test conditions.\n\n**Important:** AI visibility and overall scores are heuristic readiness signals. They do not measure actual citations, rankings, or recommendations from AI products. Results reflect only the pages and checks recorded in this audit.\n`;
      mime = "text/markdown;charset=utf-8"; extension = "md";
    } else {
      contents = JSON.stringify(report, null, 2); mime = "application/json;charset=utf-8"; extension = "json";
    }
    if (format === "markdown") contents += `\n\n${exportFooterMarkdown()}\n`;
    const filenameHost = domainOf(audit.websiteUrl).replace(/[^a-z0-9.-]/g, "-") || "website";
    const filenameDate = new Date(audit.completedAt || audit.startedAt).toISOString().slice(0, 10);
    const objectUrl = URL.createObjectURL(new Blob([contents], { type: mime }));
    const link = document.createElement("a");
    link.href = objectUrl; link.download = `${filenameHost}-audit-${filenameDate}.${extension}`;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(objectUrl);
  }
  function downloadAiAuditPdf() {
    if (!audit) return;
    const aiReport = withoutUnavailableRenderingCheck(audit.summary?.aiVisibility);
    const checks = aiReport.checks || [];
    const technical = audit.summary?.technicalSeo;
    const categoryScores = Object.entries(audit.categoryScores || {}).map(([name, score]) => `${pretty(name)}: ${fmt(score)}`);
    const checkSections = checks.map((check) => ({
      heading: `${check.name || check.id || "AI visibility check"} - ${check.tested ? (check.passed ? "Pass" : "Needs attention") : "Not tested"}`,
      lines: [check.description, check.recommendation, ...formatPdfEvidence(check.evidence)].filter(Boolean),
    }));
    const issueSections = issues.map((item) => ({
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
    const host = domainOf(audit.websiteUrl) || "website";
    const date = new Date(audit.completedAt || audit.startedAt || Date.now()).toISOString().slice(0, 10);
    downloadPdfReport({
      title: "AI Visibility & SEO Audit",
      subtitle: `${audit.websiteUrl} | ${new Date(audit.completedAt || audit.startedAt || Date.now()).toLocaleString()} | Status: ${pretty(audit.status)}`,
      filename: `${host}-ai-visibility-audit-${date}.pdf`,
      clientDetails: [["Client", visitorName || "Website owner"], ["Website", audit.websiteUrl], ["Domain", host], ["Audit reference", audit.id || audit._id || "Not available"], ["Audit date", new Date(audit.completedAt || audit.startedAt || Date.now()).toLocaleString()], ["Audit status", pretty(audit.status)], ["Pages fetched", audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length], ["Pages attempted", audit.summary?.crawl?.coverage?.attempted ?? "Not available"]],
      scoreValue: audit.summary?.aiVisibilityScore,
      scoreLabel: "AI visibility",
      sections: [
        { heading: "Executive summary", lines: [aiScoreExplanation(audit.summary?.aiVisibilityScore), `Overall score: ${fmt(audit.overallScore)}. This combines tested categories; checks that could not be tested are excluded rather than counted as passes.`, `AI check coverage: ${aiReport.testedChecks ?? 0}/${aiReport.totalChecks ?? 0} checks (${aiReport.coveragePercent ?? 0}%). Coverage is context for how much evidence supports the score.`, `Pages crawled: ${pages.length} | Findings to review: ${issues.length}`] },
        { heading: "Recommended starting points", lines: prioritizedFindings(issues, 5).map((item, index) => `${index + 1}. ${pretty(item.severity)} - ${item.title}: ${item.recommendation || item.description || "Review the finding and affected pages."}`) .concat(issues.length ? [] : ["No findings were recorded. Review coverage and re-run after significant site changes."]) },
        { heading: "Category scores", lines: categoryScores.length ? categoryScores : ["No category scores were recorded."] },
        ...formatPageSpeedPdfSections(audit.summary?.pagespeed),
        ...(audit.summary?.renderingDiff?.status === "tested" ? [{ heading: "JavaScript rendering check", lines: renderingCheckMarkdown(audit.summary.renderingDiff).split("\n") }] : []),
        { heading: "Technical SEO", lines: [
          `Links checked: ${technical?.links?.linksChecked ?? "Not tested"}`,
          `Broken links: ${technical?.links?.brokenLinks?.length ?? "Not tested"}`,
          `Redirect chains or loops: ${technical?.links?.redirectChains?.length ?? "Not tested"}`,
          `Sitemap orphan pages: ${technical?.sitemap?.orphanPages?.length ?? "Not tested"}`,
          `Hreflang issues: ${technical?.international?.findings?.length ?? "Not tested"}`,
          `Mixed content resources: ${technical?.security?.mixedContent?.length ?? "Not tested"}`,
          `Near-duplicate groups: ${technical?.duplicateContent?.groups?.length ?? "Not tested"}`,
        ] },
        ...formatTechnicalSeoPdfSections(technical),
        ...formatSchemaPdfSections(audit.summary?.schemas),
        ...formatAiResourcesPdfSections({ resources: audit.summary?.aiResources, bots: audit.summary?.aiCrawlers, robots: audit.summary?.robots, sitemap: audit.summary?.sitemaps }),
        { heading: "Entity signals and independent brand references", lines: [
          `Entity pages analyzed: ${audit.summary?.contentEntity?.pagesAnalyzed ?? "—"} · average word count: ${audit.summary?.contentEntity?.meanWordCount ?? "—"}`,
          `Brand token: ${audit.summary?.contentEntity?.brandToken || "—"} · titles containing brand: ${audit.summary?.contentEntity?.titlesContainingBrand ?? "—"}`,
          `External mention source: ${audit.summary?.externalMentions?.provider || "Not configured"} · status: ${audit.summary?.externalMentions?.status || "Not tested"} · results: ${audit.summary?.externalMentions?.totalResults ?? audit.summary?.externalMentions?.results?.length ?? 0}`,
          ...(audit.summary?.externalMentions?.results || []).map((mention) => `${mention.title || "Reference"} · ${mention.url}${mention.snippet ? ` · ${mention.snippet}` : ""}`),
          ...(audit.summary?.contentEntity?.duplicateTitleGroups || []).map((urls) => `Duplicate titles: ${urls.join(" ↔ ")}`),
          ...(audit.summary?.contentEntity?.duplicateDescriptionGroups || []).map((urls) => `Duplicate descriptions: ${urls.join(" ↔ ")}`),
        ] },
        { heading: "Crawl errors and skipped URLs", lines: (audit.summary?.crawl?.errors || []).length ? audit.summary.crawl.errors.map((item) => `${item.status || "Crawl error"} · ${item.url}${item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}${item.finalUrl ? ` · final URL ${item.finalUrl}` : ""}`) : ["No crawl errors were recorded."] },
        formatCrawledPagesPdfSection(pages),
        { heading: "AI visibility checks", lines: checkSections.length ? [] : ["No AI visibility checks were recorded."] },
        ...checkSections,
        { heading: "Audit findings", lines: issueSections.length ? [] : ["No findings were recorded."] },
        ...issueSections,
        { heading: "Crawl coverage", lines: [
          `Pages attempted: ${audit.summary?.crawl?.coverage?.attempted ?? "—"}`,
          `Pages fetched: ${audit.summary?.crawl?.coverage?.pagesFetched ?? pages.length}`,
          `Crawl limit reached: ${audit.summary?.crawl?.coverage?.capReached == null ? "—" : audit.summary.crawl.coverage.capReached ? "Yes" : "No"}`,
        ] },
        { heading: "Interpretation", lines: ["Scores are heuristic readiness signals. They do not measure actual citations or guarantee visibility in AI products. Findings are limited to the crawl and probe coverage recorded in this report."] },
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
        body: JSON.stringify({ websiteUrl: url, ownerName: name }),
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
    historyLoad();
  }, []);
  useEffect(() => {
    try { setVisitorName(window.localStorage.getItem(visitorNameStorageKey) || ""); } catch { /* local storage may be disabled */ }
  }, []);
  useEffect(() => {
    const match = window.location.hash.match(/^#client-report=([A-Za-z0-9_-]+)$/);
    if (!match) return;
    let active = true;
    const token = match[1];
    if (token.startsWith("s_")) {
      call(`/api/public-reports/${encodeURIComponent(token.slice(2))}`).then((result) => {
        if (active && result.report?.version === 1 && ["ai", "accessibility"].includes(result.report.type)) setSharedReport(result.report);
        else if (active) setSharedReportError("This shared audit report could not be opened.");
      }).catch((error) => { if (active) setSharedReportError(error.message || "This shared audit report could not be opened."); });
    } else {
      try {
        const report = decodeShareToken(token);
        if (report.version === 1 && ["ai", "accessibility"].includes(report.type)) setSharedReport(report);
      } catch { if (active) setSharedReportError("This shared audit report link is invalid."); }
    }
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!trendSite && history.length) setTrendSite(domainOf(history.find((a) => a.status === "completed")?.websiteUrl));
  }, [history, trendSite]);
  useEffect(() => {
    if (tab !== "ai" || aiSection !== "history") return;
    const timer = window.setInterval(() => historyLoad(), 2500);
    return () => window.clearInterval(timer);
  }, [tab, aiSection]);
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
  const priorityIssues = issues.filter((issue) => (issue.status || "open") === "open").slice().sort((a, b) => {
    const severity = { critical: 4, high: 3, medium: 2, low: 1 };
    return (severity[b.severity] || 0) - (severity[a.severity] || 0) || (b.scoreImpact || 0) - (a.scoreImpact || 0);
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
  if (sharedReport) return <ClientReportView report={sharedReport}/>;
  if (sharedReportError) return <main className="clientReportPage"><section className="card"><p className="eyebrow">SHARED CLIENT REPORT</p><h1>Report unavailable</h1><p className="muted">{sharedReportError}</p><a href={window.location.pathname}>Open audit tool</a></section></main>;
  return (
    <main>
      <header className="hero">
        <div>
          <p className="eyebrow">WEBSITE DISCOVERY & ACCESSIBILITY WORKSPACE</p>
          <h1>Website SEO, AI Visibility & Accessibility Auditor</h1>
          <p className="muted">
            Understand how your website is found, experienced and served.
          </p>
        </div>
        {!showHome && <button className="heroHomeButton" onClick={() => setShowHome(true)}>← Overview</button>}
      </header>
      {showHome && <section className="landingPage">
        <div className="landingHero">
          <div className="landingCopy">
            <span className="landingKicker"><i /> A clearer picture of your website</span>
            <h2>Be discoverable.<br/><span>Be accessible.</span></h2>
            <p>One practical workspace to understand how search engines and AI systems discover your site and how people experience your pages.</p>
            <div className="landingActions">
              <button onClick={() => { setTab("ai"); setAiSection("audit"); setShowHome(false); }}>Start an AI visibility audit <span aria-hidden="true">→</span></button>
              <button className="landingSecondary" onClick={() => { setTab("accessibility"); setAccessibilitySection("page"); setShowHome(false); }}>Check page accessibility <span aria-hidden="true">→</span></button>
            </div>
            <div className="landingTrust"><span>✓ Evidence-led findings</span><span>✓ Clear next steps</span><span>✓ Saved audit history</span></div>
          </div>
          <div className={`landingVisual ${heroLens === "discovery" ? "discoveryLens" : "accessibilityLens"}`} aria-label="Interactive audit preview">
            <div className="visualGlow" />
            <div className="orbit orbitOne"/><div className="orbit orbitTwo"/>
            <div className="visualEyebrow"><span className="livePulse"/> EXPLORE AN AUDIT LENS</div>
            <div className="lensSwitch" role="group" aria-label="Choose an audit preview">
              <button className={heroLens === "discovery" ? "selected" : ""} onClick={() => setHeroLens("discovery")} aria-pressed={heroLens === "discovery"}><span>✦</span> AI & SEO</button>
              <button className={heroLens === "accessibility" ? "selected" : ""} onClick={() => setHeroLens("accessibility")} aria-pressed={heroLens === "accessibility"}><span>◉</span> Access</button>
            </div>
            <div className="floatingTag tagSearch"><span>⌕</span> Discover</div>
            <div className="floatingTag tagAi"><span>✦</span> AI ready</div>
            <div className="floatingTag tagAccess"><span>✓</span> Inclusive</div>
            <div className="auditPreview">
              <div className="previewTop"><div><span className="previewDot"/><span className="previewDot"/><span className="previewDot"/></div><span>INTERACTIVE PREVIEW</span><b>•••</b></div>
              <div className="previewHeading" aria-live="polite"><div className="previewMark">{heroLens === "discovery" ? "✦" : "◉"}</div><div><b>{heroLens === "discovery" ? "Search & AI discovery" : "Inclusive page experience"}</b><small>{heroLens === "discovery" ? "See what helps people and AI find you" : "Find barriers and see how to fix them"}</small></div><span className="previewMode">{heroLens === "discovery" ? "DISCOVERY" : "ACCESSIBILITY"}</span></div>
              <div className="previewChecks" key={heroLens} aria-live="polite">
                {(heroLens === "discovery" ? ["Crawler access", "Structured data", "AI-readable content"] : ["Page structure", "Form labels", "Keyboard access"]).map((label) => <span className="previewCheck" key={label}><i aria-hidden="true">✓</i>{label}</span>)}
              </div>
              {[{id:"discovery",icon:"↗",title:"Search visibility",sub:"SEO & AI discovery",color:"blue",width:"78%"},{id:"accessibility",icon:"◉",title:"Page accessibility",sub:"Inclusive experiences",color:"violet",width:"64%"},].map((item) => <button type="button" className={`previewRow ${heroLens === item.id ? "focused" : ""}`} key={item.title} onClick={() => setHeroLens(item.id)} aria-pressed={heroLens === item.id}><span className={`previewIcon ${item.color}`}>{item.icon}</span><span className="previewRowBody"><span><b>{item.title}</b><small>{item.sub}</small></span><span className="previewArrow">{heroLens === item.id ? "✓" : "↗"}</span><span className="previewTrack"><i style={{width:item.width}}/></span></span></button>)}
              <div className="previewSweep" />
            </div>
            <div className="visualCaption"><span className="livePulse"/> {heroLens === "discovery" ? "Find your next discovery opportunity" : "Make every page work for more people"}</div>
          </div>
        </div>
        <div className="landingIntro"><div><p className="eyebrow">WHAT YOU CAN DO</p><h2>Make every part of your site work better.</h2><p>Choose a focused audit to find issues, understand their impact and decide what to fix next.</p></div></div>
        <div className="landingCards">
          <button className="landingCard aiCard" onClick={() => { setTab("ai"); setAiSection("audit"); setShowHome(false); }}><span className="landingCardIcon">✦</span><span className="landingCardLabel">01 · DISCOVERY</span><h3>AI visibility & SEO</h3><p>Check crawl access, AI-readable resources, structured data, useful content and brand signals.</p><span className="landingCardLink">Explore visibility audit <b>→</b></span></button>
          <button className="landingCard accessCard" onClick={() => { setTab("accessibility"); setAccessibilitySection("page"); setShowHome(false); }}><span className="landingCardIcon">◉</span><span className="landingCardLabel">02 · INCLUSION</span><h3>Page accessibility</h3><p>Inspect a page for accessibility barriers, review affected elements and get practical code suggestions.</p><span className="landingCardLink">Explore accessibility audit <b>→</b></span></button>
        </div>
        <div className="landingBottom"><span className="bottomSpark">✳</span><div><b>Better websites start with knowing what to improve.</b><p>Run an audit to get a clear, evidence-based starting point.</p></div><button onClick={() => { setTab("ai"); setAiSection("audit"); setShowHome(false); }}>Run your first audit <span aria-hidden="true">→</span></button></div>
        <p className="landingNote">Audit scores are evidence-based signals, not guarantees of search rankings, AI citations or full legal compliance.</p>
      </section>}
      {!showHome && <>
      <nav className="tabs">
        <button
          className={tab === "ai" ? "active" : ""}
          onClick={() => { setTab("ai"); setAiSection("audit"); }}
        >
          AI Visibility
        </button>
        <button
          className={tab === "accessibility" ? "active" : ""}
          onClick={() => { setTab("accessibility"); setAccessibilitySection("page"); }}
        >
          Accessibility Audit
        </button>
      </nav>
      {tab === "ai" && <nav className="tabs secondaryTabs" aria-label="AI visibility views">
        <button className={aiSection === "audit" ? "active" : ""} aria-current={aiSection === "audit" ? "page" : undefined} onClick={() => setAiSection("audit")}>AI Visibility Audit</button>
        <button className={aiSection === "history" ? "active" : ""} aria-current={aiSection === "history" ? "page" : undefined} onClick={() => setAiSection("history")}>Audit History</button>
      </nav>}
      {tab === "accessibility" && <nav className="tabs secondaryTabs" aria-label="Accessibility views">
        <button className={accessibilitySection === "page" ? "active" : ""} aria-current={accessibilitySection === "page" ? "page" : undefined} onClick={() => setAccessibilitySection("page")}>Page Accessibility</button>
        <button className={accessibilitySection === "history" ? "active" : ""} aria-current={accessibilitySection === "history" ? "page" : undefined} onClick={() => setAccessibilitySection("history")}>Accessibility History</button>
      </nav>}
      {tab === "accessibility" && accessibilitySection === "page" && <AccessibilityAuditPanel onViewHistory={() => setAccessibilitySection("history")} />}
      {tab === "accessibility" && accessibilitySection === "history" && <AccessibilityHistoryPanel />}
      {tab === "ai" && aiSection === "audit" && (
        <>
          <section className="card">
            <h2>Run an AI visibility audit</h2>
            <p className="muted">
              Evaluates crawl access, AI-readable resources, entity signals,
              structured data, content usefulness and independent brand
              references.
            </p>
            <form onSubmit={submit}>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://yourwebsite.com"
              />
              <button disabled={busy || !url.trim()}>
                {busy ? "Audit running…" : "Run AI visibility audit"}
              </button>
              <button type="button" className="secondaryButton" onClick={resetAudit}>
                Reset for new audit
              </button>
            </form>
            {showNamePrompt && <NamePrompt initialName={visitorName} onContinue={continueWithName} onCancel={() => setShowNamePrompt(false)} />}
            {error && <p className="error">{error}</p>}
          </section>
          {audit && (
            <>
              {audit.status === "completed" && <section className="auditComplete"><span className="completeMark">✓</span><div><b>Audit complete</b><p>{audit.websiteUrl} · {new Date(audit.completedAt || audit.startedAt).toLocaleString()}</p></div><div className="auditActions"><button className="secondaryButton" onClick={downloadAiAuditPdf}>Export PDF</button><button className="secondaryButton" onClick={() => downloadAuditReport("markdown")}>Download report</button><button className="secondaryButton" onClick={() => downloadAuditReport("json")}>Export JSON</button><ShareReportButton report={{...audit,type:"ai",aiVisibilityScore:audit.summary?.aiVisibilityScore,issues,pages}}/><button className="secondaryButton" onClick={() => setAiSection("history")}>View history</button></div></section>}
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
                  detail="Maximum 100 pages"
                />
                <Metric
                  label="AI recommendations"
                  value={recs.length}
                  detail="Prioritized improvement actions"
                />
              </div>
              {audit.status === "completed" && audit.summary?.renderingDiff?.status === "tested" && <RenderingCheckPanel data={audit.summary.renderingDiff} />}
              {issues.length > 0 && <section className="card issueToolbar">
                <div className="sectionHeading"><div><p className="eyebrow">FINDINGS WORKSPACE</p><h2>Track audit findings</h2><p className="muted">Search findings, filter by severity or status, and update each item as you work.</p></div><div className="issueStatusCounts">{["open","fixed","ignored"].map((s) => <span key={s} className={`issueCount ${s}`}><b>{issueCounts[s]}</b> {pretty(s)}</span>)}</div></div>
                <div className="issueFilters"><input type="search" value={issueQuery} onChange={(e) => setIssueQuery(e.target.value)} placeholder="Search findings or categories" aria-label="Search findings"/><select value={issueSeverity} onChange={(e) => setIssueSeverity(e.target.value)} aria-label="Filter findings by severity"><option value="all">All severities</option>{["critical","high","medium","low"].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select><select value={issueStatus} onChange={(e) => setIssueStatus(e.target.value)} aria-label="Filter findings by status"><option value="all">All statuses</option>{["open","fixed","ignored"].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select><button className="secondaryButton" onClick={() => {setIssueQuery("");setIssueSeverity("all");setIssueStatus("all");}}>Clear filters</button></div>
              </section>}
              {audit.status === "completed" && issues.length > 0 && <section className="card startHerePanel"><div><p className="eyebrow">A SIMPLE PLACE TO START</p><h2>Your highest-priority fixes</h2><p className="muted">Start with serious issues that affect important pages, then re-run the audit to check what changed.</p></div>{priorityIssues.length ? <ol>{priorityIssues.map((issue,index)=><li key={issue._id || issue.title}><span className={`severity ${issue.severity}`}>{pretty(issue.severity)}</span><div><b>{issue.title}</b><small>{pretty(issue.category)} · {pretty(issue.effort)} effort{issue.scoreImpact ? ` · up to ${issue.scoreImpact} heuristic points` : ""}</small></div></li>)}</ol> : <p className="emptyState">No open fixes right now. Check the filters for fixed or ignored findings.</p>}<button type="button" className="secondaryButton" onClick={()=>document.getElementById("ai-priority-plan")?.scrollIntoView({behavior:"smooth",block:"start"})}>Review fix details</button></section>}
              {audit.status === "completed" && pages.length > 0 && <section className="card pageIssueSection"><details><summary>Page-by-page audit findings <span className="countBadge">{pages.length} pages</span></summary><p className="muted">Findings are matched to pages when the audit identified affected URLs. Site-wide findings may not be listed against an individual page.</p><div className="tableWrap"><table><thead><tr><th>Page</th><th>HTTP</th><th>Content</th><th>Issues</th><th>Next step</th></tr></thead><tbody>{pageIssueRows.map(({page,issues:pageFindings},index)=><tr key={page._id || page.url || index}><td><a href={page.url} target="_blank" rel="noreferrer">{page.title || page.url}</a><small>{page.url}</small></td><td>{page.statusCode ?? page.fetchStatus ?? "—"}</td><td>{page.wordCount == null ? "—" : `${page.wordCount} words`}</td><td>{pageFindings.length ? <>{pageFindings.length} issue{pageFindings.length===1?"":"s"}<small>{pageFindings.map((item)=>item.title).join(" · ")}</small></> : <span className="status good">No linked findings</span>}</td><td>{pageFindings[0]?.recommendation || (pageFindings.length ? "Review findings" : "No page-specific fix listed")}</td></tr>)}</tbody></table></div></details></section>}
              {["queued", "running"].includes(audit.status) && (
                <section className="card liveProgress" aria-live="polite">
                  <div className="rowBetween">
                    <h2>Live audit progress</h2>
                    <b>{audit.progress?.percent ?? 0}%</b>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Audit progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={audit.progress?.percent ?? 0}
                    style={{
                      height: 12,
                      borderRadius: 999,
                      overflow: "hidden",
                      background: "var(--line, #e5e7eb)",
                      margin: "12px 0",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, Math.max(0, audit.progress?.percent ?? 0))}%`,
                        height: "100%",
                        background: "var(--accent, #16a36a)",
                        transition: "width 350ms ease",
                      }}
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
                  AI visibility is the dominant scoring component. Not-tested
                  checks are excluded rather than treated as passing.
                </p>
                <div className="scoreGrid">
                  {cats.map((c) => (
                    <div key={c} className="scoreItem">
                      <div className="rowBetween">
                        <b>{pretty(c)}</b>
                        <b>{fmt(audit.categoryScores?.[c])}</b>
                      </div>
                      <div className="bar">
                        <span
                          style={{
                            width: `${audit.categoryScores?.[c] ?? 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p>{ai?.note}</p>
              </section>
              <AIGeneratorPanel audit={audit} pages={pages} />
              <PageSpeedPanel data={audit.summary?.pagespeed} />
              <TechnicalSeoPanel data={audit.summary?.technicalSeo} crawledPages={pages} />
              <section className="card" id="ai-priority-plan">
                <h2>Priority AI visibility improvement plan</h2>
                {visibleIssues("ai").length === 0 ? (
                  <p>
                    {recs.length === 0 ? "No AI visibility recommendations were generated from the tested signals. Review test coverage before concluding the site is fully optimized." : "No AI findings match these filters. Clear filters to see all AI findings."}
                  </p>
                ) : (
                  visibleIssues("ai").map((r, i) => (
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
                      <p>
                        <b>Recommended fix:</b> {r.recommendation}
                      </p>
                      <div className="meta">
                        Effort: {pretty(r.effort)} · Potential score impact:{" "}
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
                        <pre>{JSON.stringify(r.evidence, null, 2)}</pre>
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
              </section>
              <section className="card">
                <h2>AI visibility checks</h2>
                <div className="tableWrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Check</th>
                        <th>Result</th>
                        <th>Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(ai?.checks || []).map((c) => (
                        <tr key={c.name}>
                          <td>{c.name}</td>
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
                            <pre>{JSON.stringify(c.evidence)}</pre>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="card">
                <h2>SEO & technical issues</h2>
                <div className="grid">
                  {Object.entries(counts).map(([s, n]) => (
                    <Metric key={s} label={s.toUpperCase()} value={n} />
                  ))}
                </div>
                {visibleIssues("technical").map((i) => (
                    <article className="recommendation" key={i._id}>
                      <div className="rowBetween"><h3>{i.title} <span className={`severity ${i.severity}`}>{i.severity}</span></h3><select aria-label={`Status for ${i.title}`} value={i.status || "open"} onChange={(e) => updateIssueStatus(i, e.target.value)}><option value="open">Open</option><option value="fixed">Fixed</option><option value="ignored">Ignored</option></select></div>
                      <p>{i.description}</p>
                      <p>
                        <b>Fix:</b> {i.recommendation}
                      </p>
                    </article>
                  ))}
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
                  <pre>
                    {JSON.stringify(audit.summary?.aiCrawlers || [], null, 2)}
                  </pre>
                </details>
                <details>
                  <summary>AI resources</summary>
                  <pre>
                    {JSON.stringify(audit.summary?.aiResources || [], null, 2)}
                  </pre>
                </details>
              </section>
            </>
          )}
        </>
      )}
      {tab === "ai" && aiSection === "history" && (
        <section className="card">
          <div className="sectionHeading historyHeading"><div><p className="eyebrow">MONITORING</p><h2>Audit history & trends</h2><p className="muted">Your audits saved in this browser only. Follow score movement and compare completed runs.</p></div><span className="countBadge">{history.length} saved audits</span></div>
          <section className="trendPanel"><div className="rowBetween"><div><h3>Score trend</h3><p className="muted">Last 12 completed audits for one website.</p></div><select aria-label="Choose website for score trend" value={trendSite} onChange={(e) => setTrendSite(e.target.value)}>{historySites.map(([host, siteUrl]) => <option key={host} value={host}>{host || siteUrl}</option>)}</select></div><ScoreTrend audits={trendAudits}/></section>
          <div className="compareControls">
            <label>Earlier audit<select value={compareIds.older} onChange={(e) => {setCompareIds({older:e.target.value,newer:""});setComparison(null);}}><option value="">Choose an audit</option>{completedHistory.map((a) => <option key={a.id} value={a.id}>{a.websiteUrl} · {new Date(a.startedAt).toLocaleString()}</option>)}</select></label>
            <label>Later audit<select value={compareIds.newer} onChange={(e) => {setCompareIds((v) => ({ ...v, newer: e.target.value }));setComparison(null);}}><option value="">Choose a later audit</option>{compareOptions.map((a) => <option key={a.id} value={a.id}>{a.websiteUrl} · {new Date(a.startedAt).toLocaleString()}</option>)}</select></label>
            <button onClick={compareAudits} disabled={compareBusy || !compareIds.older || !compareIds.newer}>{compareBusy ? "Comparing…" : "Compare audits"}</button>
          </div>
          {comparison && <section className="comparisonPanel">
            <div className="rowBetween"><div><h3>Change summary</h3><p className="muted">{comparison.older.websiteUrl} · {new Date(comparison.older.startedAt).toLocaleDateString()} → {new Date(comparison.newer.startedAt).toLocaleDateString()}</p></div><button className="secondaryButton" onClick={() => setComparison(null)}>Clear comparison</button></div>
            <div className="comparisonStats"><div><small>Overall score</small><b>{fmt(comparison.older.overallScore)} → {fmt(comparison.newer.overallScore)} <span className="delta">{comparison.older.overallScore != null && comparison.newer.overallScore != null ? `${comparison.newer.overallScore - comparison.older.overallScore > 0 ? "+" : ""}${comparison.newer.overallScore - comparison.older.overallScore}` : "—"}</span></b></div><div><small>AI visibility</small><b>{fmt(comparison.older.aiVisibilityScore)} → {fmt(comparison.newer.aiVisibilityScore)} <span className="delta">{comparison.older.aiVisibilityScore != null && comparison.newer.aiVisibilityScore != null ? `${comparison.newer.aiVisibilityScore - comparison.older.aiVisibilityScore > 0 ? "+" : ""}${comparison.newer.aiVisibilityScore - comparison.older.aiVisibilityScore}` : "—"}</span></b></div><div><small>Pages crawled</small><b>{comparison.older.summary?.crawl?.coverage?.pagesFetched ?? "—"} → {comparison.newer.summary?.crawl?.coverage?.pagesFetched ?? "—"}</b></div><div><small>Issues added</small><b>{comparison.added.length}</b></div><div><small>No longer detected</small><b>{comparison.resolved.length}</b></div></div>
            <div className="tableWrap"><table><thead><tr><th>Score category</th><th>Earlier</th><th>Later</th><th>Change</th></tr></thead><tbody>{[...new Set([...Object.keys(comparison.older.categoryScores || {}), ...Object.keys(comparison.newer.categoryScores || {})])].map((c) => { const before = comparison.older.categoryScores?.[c], after = comparison.newer.categoryScores?.[c]; return <tr key={c}><td>{pretty(c)}</td><td>{fmt(before)}</td><td>{fmt(after)}</td><td>{before != null && after != null ? `${after - before > 0 ? "+" : ""}${after - before}` : "—"}</td></tr>; })}</tbody></table></div>
            <div className="comparisonIssues"><div><b>New issues ({comparison.added.length})</b>{comparison.added.length ? <ul>{comparison.added.map((i) => <li key={i._id}>{i.title} <span className={`severity ${i.severity}`}>{i.severity}</span></li>)}</ul> : <p className="muted">No new issues found.</p>}</div><div><b>No longer detected ({comparison.resolved.length})</b>{comparison.resolved.length ? <ul>{comparison.resolved.map((i) => <li key={i._id}>{i.title}</li>)}</ul> : <p className="muted">No earlier issues were absent from the later scan.</p>}</div></div>
            {(comparison.verifiedFixed.length > 0 || comparison.stillDetectedFixed.length > 0) && <div className="verificationSummary"><b>Follow-up on items marked fixed in the earlier audit</b><p>{comparison.verifiedFixed.length} were not detected in this scan · {comparison.stillDetectedFixed.length} are still detected and may need another review.</p><small>“Not detected” is scan evidence, not proof of a complete fix. Confirm important changes manually.</small></div>}
            <p className="generatorNote">Scan results can vary with crawl coverage and website changes. “No longer detected” means the later audit did not report that finding.</p>
          </section>}
          {history.length === 0 ? (
            <div className="historyEmpty"><h3>Your audit history will appear here</h3><p>Run an audit to start tracking your website’s scores and findings over time.</p><button onClick={() => setAiSection("audit")}>Run an audit</button></div>
          ) : (
            <><div className="historyFilters"><input type="search" aria-label="Search websites in audit history" placeholder="Search websites" value={historyQuery} onChange={(e) => setHistoryQuery(e.target.value)}/><select aria-label="Filter history by website" value={historySite} onChange={(e) => setHistorySite(e.target.value)}><option value="all">All websites</option>{historySites.map(([host]) => <option key={host} value={host}>{host}</option>)}</select><select aria-label="Filter history by status" value={historyStatus} onChange={(e) => setHistoryStatus(e.target.value)}><option value="all">All statuses</option>{["completed","running","queued","failed"].map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select><span className="muted">Showing {historyFiltered.length} of {history.length}</span></div>
            {historyFiltered.length === 0 ? <div className="emptyState">No saved audits match these filters.</div> : <div className="tableWrap">
              <table>
                <thead>
                  <tr>
                    <th>Website</th>
                    <th>Status</th>
                    <th>AI score</th>
                    <th>Overall</th>
                    <th>Started</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {historyFiltered.map((a) => (
                    <tr key={a.id}>
                      <td>{a.websiteUrl}</td>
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
      <p className="auditDisclaimer muted">
        AI visibility scores are evidence-based heuristics, not guarantees of
        citations or ranking in ChatGPT, Gemini, Claude, Perplexity or other AI
        systems.
      </p>
    </main>
  );
}
