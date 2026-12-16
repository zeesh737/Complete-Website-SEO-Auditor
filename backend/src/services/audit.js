import { enrichIssues } from "./issueGuidance.js";
import { Audit, Page, Issue } from "../models.js";
import { cfg } from "../config.js";
import { validateURL, sameHost } from "./security.js";
import { robots, sitemaps, botChecks } from "./discovery.js";
import { crawl } from "./crawler.js";
import { schemas, aiResources, contentEntity, issuesFor } from "./analysis.js";
import { pageSpeed, brandMentions, chromeUxReport } from "./external.js";
import { score } from "./scoring.js";
import { evaluateAIVisibility } from "./aiVisibility.js";
import { analyzeTechnicalSeo, technicalSeoIssues } from "./seoIntelligence.js";
import { compareRenderedPage } from "./renderDiff.js";
import { runLenses } from "../lib/lenses/index.js";

async function progress(auditId, stage, percent, message, extra = {}) {
  const value = {
    stage,
    percent,
    message,
    updatedAt: new Date(),
    ...extra
  };
  await Audit.updateOne(
    { _id: auditId },
    { $set: { progress: value } }
  );
}

export async function runAudit(id, input, options = {}) {
  const a = await Audit.findById(id);
  if (!a) throw Error("Audit record not found");
  const lenses = [...new Set(options.lenses?.length ? options.lenses : a.lenses?.length ? a.lenses : ['seo'])];
  const userProfiles = Array.isArray(options.profiles) ? options.profiles : [];
  const userTask = options.task || 'browse';

  let { url, host } = await validateURL(input);
  a.status = "running";
  a.websiteUrl = url;
  a.hostname = host;
  a.lenses = lenses;
  a.error = null;
  a.startedAt = new Date();
  a.progress = {
    stage: "initializing",
    percent: 2,
    message: "Preparing website audit",
    pagesFetched: 0,
    pagesAttempted: 0,
    totalPages: cfg.maxPages,
    updatedAt: new Date()
  };
  await a.save();

  try {
    await progress(id, "robots", 6, "Checking robots.txt and crawler permissions");
    const rb = await robots(url);
    if (rb.finalUrl) {
      try {
        const requestedRoot = new URL(url);
        const resolvedRobots = new URL(rb.finalUrl);
        if (sameHost(resolvedRobots.href, requestedRoot.hostname) && (requestedRoot.hostname !== resolvedRobots.hostname || requestedRoot.protocol !== resolvedRobots.protocol)) {
          requestedRoot.protocol = resolvedRobots.protocol;
          requestedRoot.host = resolvedRobots.host;
          const canonicalRoot = await validateURL(requestedRoot.href);
          url = canonicalRoot.url;
          host = canonicalRoot.host;
          a.websiteUrl = url;
          a.hostname = host;
          await a.save();
        }
      } catch {}
    }

    await progress(id, "sitemaps", 12, "Discovering XML sitemaps and URLs");
    const sm = await sitemaps(url, rb.sitemaps);

    await progress(id, "crawl", 18, "Crawling website pages", {
      pagesFetched: 0,
      pagesAttempted: 0,
      totalPages: cfg.maxPages
    });
    let lastCrawlProgressAt = 0;
    const cr = await crawl(url, host, sm.urls, rb, async (stats) => {
      const now = Date.now();
      if (now - lastCrawlProgressAt < 500 && stats.pagesAttempted < cfg.maxPages) return;
      lastCrawlProgressAt = now;
      const crawlPercent = Math.min(
        66,
        18 + Math.round((stats.pagesAttempted / cfg.maxPages) * 48)
      );
      await progress(
        id,
        "crawl",
        crawlPercent,
        `Crawled ${stats.pagesFetched} pages · attempted ${stats.pagesAttempted}`,
        {
          pagesFetched: stats.pagesFetched,
          pagesAttempted: stats.pagesAttempted,
          totalPages: cfg.maxPages,
          queued: stats.queued,
          crawlErrors: stats.errors
        }
      );
    }, { maxPages: cfg.maxPages, timeout: cfg.timeout });

    const p = cr.pages;
    if (!lenses.includes('seo')) {
      await progress(id, "accessibility", 70, "Reviewing accessibility barriers and evidence", { pagesFetched: p.length, pagesAttempted: cr.attemptedUrls, totalPages: cfg.maxPages });
      const accessibility = await runLenses(lenses, { accessibility: { pages: p, profiles: userProfiles, task: userTask, includeRendered: true } });
      await progress(id, "saving_results", 95, "Saving accessibility findings");
      await Page.deleteMany({ auditId: id });
      await Issue.deleteMany({ auditId: id });
      if (p.length) await Page.insertMany(p.map((page) => {
        const { _analysisText, allLinks, sourceHtml, ...storedPage } = page;
        return { ...storedPage, auditId: id };
      }));
      a.summary = { crawl: { errors: cr.errors, attemptedUrls: cr.attemptedUrls, crawlCap: cr.crawlCap, concurrency: cr.concurrency, coverage: cr.coverage }, lenses: accessibility, accessibility: accessibility.accessibility };
      a.status = p.length ? "completed" : "failed";
      a.error = p.length ? null : "Crawler retrieved no HTML pages; inspect crawl errors and worker logs.";
      a.completedAt = new Date();
      a.overallScore = accessibility.accessibility?.score ?? null;
      a.categoryScores = { accessibility: accessibility.accessibility?.score ?? null };
      a.progress = { stage: a.status, percent: 100, message: a.status === "completed" ? "Accessibility review completed" : a.error, pagesFetched: p.length, pagesAttempted: cr.attemptedUrls, totalPages: cfg.maxPages, updatedAt: new Date() };
      await a.save();
      return a;
    }
    await progress(id, "analysis", 68, "Analyzing content, metadata and structured data", {
      pagesFetched: p.length,
      pagesAttempted: cr.attemptedUrls,
      totalPages: cfg.maxPages
    });

    const sc = schemas(p);
    const bots = botChecks(rb, url);
    const ce = contentEntity(p, host, sc);

    await progress(id, "technical_seo", 71, "Checking links, social metadata, hreflang, security and duplicate content", {
      pagesFetched: p.length,
      pagesAttempted: cr.attemptedUrls,
      totalPages: cfg.maxPages
    });
    const technicalSeo = await analyzeTechnicalSeo({ baseUrl: url, sitemapUrls: sm.urls, pages: p });

    await progress(id, "ai_resources", 73, "Checking AI discovery resources");
    const ai = await aiResources(url);

    await progress(id, "rendering_comparison", 76, "Comparing raw HTML with the rendered page");
    const renderingDiff = await compareRenderedPage(url, p.find((page) => page.fetchStatus === "success") || null);

    await progress(id, "external_checks", 78, "Running PageSpeed and external brand checks");
    const [mobile, desktop, mentions, crux] = await Promise.all([
      pageSpeed(url, "mobile"),
      pageSpeed(url, "desktop"),
      brandMentions(host),
      chromeUxReport(url),
    ]);

    await progress(id, "scoring", 88, "Calculating AI visibility and SEO scores");
    const aiVisibility = evaluateAIVisibility({
      pages: p,
      robots: rb,
      bots,
      resources: ai,
      schemaSummary: sc,
      entity: ce,
      mentions,
      renderingDiff
    });

    const issues = [...issuesFor(p), ...technicalSeoIssues(technicalSeo), ...aiVisibility.recommendations];
    const checks = [];
    const add = (category, passed, tested = true) =>
      checks.push({ category, passed: !!passed, tested });

    if (rb.status === "tested") add("technical", true);
    for (const x of p.filter((x) => x.fetchStatus === "success")) {
      add("technical", x.statusCode === 200);
      add("technical", !!x.canonical);
      add("content", !!x.title);
      add("content", !!x.metaDescription);
      add("content", !!x.headings?.h1?.length);
      add("content", (x.images || []).every((i) => i.hasAlt));
    }
    bots.forEach((x) =>
      add("ai_crawler", x.allowed === true, x.status === "tested"),
    );
    ai.forEach((x) =>
      add("ai_discovery", x.found === true, x.status === "tested"),
    );
    for (const result of [mobile, desktop]) {
      const performanceScore = result.scores?.performance;
      const performanceWasTested = result.status === "tested" && Number.isFinite(performanceScore);
      checks.push({
        category: "performance",
        value: performanceWasTested ? performanceScore / 100 : null,
        tested: performanceWasTested,
      });
    }

    for (const type of [
      "Organization", "WebSite", "SoftwareApplication",
      "Product", "Article", "BreadcrumbList"
    ]) {
      add(
        "structured_data",
        type === "Organization" ? sc.publisherIdentity.found : sc.types[type].found,
        p.length > 0 && (["Organization", "WebSite"].includes(type) || sc.types[type].found)
      );
    }

    add("entity", p.length > 0, p.length > 0);
    add("technical", technicalSeo.links.brokenLinks.length === 0, technicalSeo.links.status === "tested");
    add("technical", technicalSeo.sitemap.orphanPages.length === 0, technicalSeo.sitemap.status === "tested");
    add("technical", technicalSeo.social.imageProblems.length === 0 && technicalSeo.social.missingOpenGraphImageUrls.length === 0, technicalSeo.social.status === "tested");
    add("technical", technicalSeo.international.findings.length === 0 && technicalSeo.international.paginationFindings.length === 0, technicalSeo.international.status === "tested");
    add("technical", Object.values(technicalSeo.security.headers).every((header) => header.missingUrls.length === 0) && technicalSeo.security.mixedContent.length === 0, technicalSeo.security.status === "tested");
    add("technical", technicalSeo.duplicateContent.groups.length === 0 && technicalSeo.canonicalMismatches.length === 0, technicalSeo.duplicateContent.status === "tested");
    add("brand_authority", (mentions.results || []).length > 0, mentions.status === "tested");
    for (const check of aiVisibility.checks) {
      add("ai_visibility", check.passed, check.tested);
    }

    const scoring = score(checks, cfg.weights);

    const lensResults = await runLenses(lenses, {
      scoring,
      issues,
      summary: { aiVisibilityScore: aiVisibility.score },
      accessibility: { pages: p, profiles: userProfiles, task: userTask, includeRendered: true },
    });

    if (rb.status !== "tested") {
      issues.push({
        category: "technical",
        severity: "high",
        title: "robots.txt could not be verified",
        description: "Could not retrieve usable robots.txt.",
        affectedUrls: [new URL("/robots.txt", url).href],
        evidence: rb,
        recommendation: "Make robots.txt reachable and valid."
      });
    }

    for (const bot of bots) {
      if (bot.status === "tested" && !bot.allowed) {
        issues.push({
          category: "ai_crawler",
          severity: "medium",
          title: `${bot.userAgent} disallowed by robots.txt`,
          description: "Published policy disallows this crawler for homepage.",
          affectedUrls: [new URL("/robots.txt", url).href],
          evidence: bot,
          recommendation: "Review the crawler policy and allow only if intended."
        });
      }
    }

    const rank = { critical: 0, high: 1, medium: 2, low: 3 };
    issues.sort((x, y) => rank[x.severity] - rank[y.severity]);

    await progress(id, "saving_results", 95, "Saving audit results and recommendations");
    await Page.deleteMany({ auditId: id });
    await Issue.deleteMany({ auditId: id });
    if (p.length) {
      await Page.insertMany(p.map((page) => {
        const { _analysisText, allLinks, sourceHtml, ...storedPage } = page;
        return { ...storedPage, auditId: id };
      }));
    }
    if (issues.length) {
      await Issue.insertMany(enrichIssues(issues, p).map((issue) => ({ ...issue, auditId: id })));
    }

    a.summary = {
      robots: {
        status: rb.status,
        httpStatus: rb.httpStatus ?? null,
        error: rb.error ?? null,
        text: rb.text ?? null
      },
      sitemaps: sm,
      crawl: {
        errors: cr.errors,
        attemptedUrls: cr.attemptedUrls,
        crawlCap: cr.crawlCap,
        concurrency: cr.concurrency,
        coverage: cr.coverage
      },
      technicalSeo,
      schemas: sc,
      aiCrawlers: bots,
      aiResources: ai,
      renderingDiff,
      pagespeed: { mobile, desktop },
      crux,
      contentEntity: ce,
      externalMentions: mentions,
      aiVisibility,
      lenses: lensResults,
      accessibility: lensResults.accessibility || null,
      issueCounts: Object.fromEntries(
        ["critical", "high", "medium", "low"].map((severity) => [
          severity,
          issues.filter((issue) => issue.severity === severity).length
        ])
      ),
      scoring,
      aiVisibilityScore: aiVisibility.score
    };

    a.status = p.length ? "completed" : "failed";
    a.error = p.length
      ? null
      : "Crawler retrieved no HTML pages; inspect crawl errors and worker logs.";
    a.completedAt = new Date();
    a.overallScore = scoring.overall;
    a.categoryScores = scoring.categories;
    a.progress = {
      stage: a.status === "completed" ? "completed" : "failed",
      percent: 100,
      message: a.status === "completed" ? "Audit completed successfully" : a.error,
      pagesFetched: p.length,
      pagesAttempted: cr.attemptedUrls,
      totalPages: cfg.maxPages,
      updatedAt: new Date()
    };
    await a.save();
    return a;
  } catch (error) {
    a.status = "failed";
    a.error = error.message;
    a.completedAt = new Date();
    a.progress = {
      stage: "failed",
      percent: 100,
      message: error.message,
      updatedAt: new Date()
    };
    await a.save();
    throw error;
  }
}
