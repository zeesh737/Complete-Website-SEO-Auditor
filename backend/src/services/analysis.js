import { getFollowingRedirects } from "./http.js";
const TYPES = [
  "Organization",
  "WebSite",
  "SoftwareApplication",
  "Product",
  "Article",
  "BreadcrumbList",
];
function types(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => types(x, out));
  else if (v && typeof v === "object") {
    const t = v["@type"];
    if (typeof t === "string") out.push(t.split("/").pop());
    if (Array.isArray(t))
      t.forEach((x) => out.push(String(x).split("/").pop()));
    Object.values(v).forEach((x) => types(x, out));
  }
  return out;
}
export function schemas(pages) {
  const map = Object.fromEntries(TYPES.map((t) => [t, []])),
    bad = [];
  for (const p of pages)
    for (const s of p.structuredData || []) {
      if (s.parseError) {
        bad.push(p.url);
        continue;
      }
      for (const t of new Set(types(s))) if (map[t]) map[t].push(p.url);
    }
  return {
    types: Object.fromEntries(
      Object.entries(map).map(([k, v]) => [
        k,
        { found: !!v.length, urls: [...new Set(v)] },
      ]),
    ),
    malformedJsonLdUrls: [...new Set(bad)],
  };
}

export async function aiResources(base) {
  const paths = [
    '/llms.txt',
    '/llms-full.txt',
    '/.well-known/ai-plugin.json',
    '/ai.txt'
  ];

  return Promise.all(paths.map(async (path) => {
    try {
      const r = await getFollowingRedirects(new URL(path, base).href);
      const contentType = String(r.headers?.['content-type'] || '').toLowerCase();
      const body = typeof r.data === 'string'
        ? r.data
        : JSON.stringify(r.data ?? '');
      const isHtml = contentType.includes('text/html') ||
        /^<!doctype\s+html|^<html[\s>]/i.test(body.trim());
      const found = r.status === 200 && body.trim().length > 0 && !isHtml;
      let quality = null;
      if (path === '/llms.txt' || path === '/llms-full.txt') {
        const baseHost = new URL(base).hostname.toLowerCase().replace(/^www\./, '');
        const rawLinks = [...body.matchAll(/\[[^\]]+\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((match) => match[1]);
        const links = [...new Set(rawLinks.flatMap((href) => {
          try {
            if (/^(mailto:|tel:|javascript:)/i.test(href)) return [];
            const parsed = new URL(href, base);
            return ['http:', 'https:'].includes(parsed.protocol) ? [parsed.href] : [];
          } catch { return []; }
        }))];
        quality = {
          characterCount: body.trim().length,
          wordCount: body.trim() ? body.trim().split(/\s+/).length : 0,
          nonEmptyLineCount: body.split(/\r?\n/).filter((line) => line.trim()).length,
          headingCount: [...body.matchAll(/^#{1,6}\s+.+$/gm)].length,
          linkCount: rawLinks.length,
          uniqueLinkCount: links.length,
          internalLinkCount: links.filter((link) => new URL(link).hostname.toLowerCase().replace(/^www\./, '') === baseHost).length,
          linkExamples: links.slice(0, 10)
        };
      }

      return {
        path,
        status: 'tested',
        httpStatus: r.status,
        found,
        finalUrl: r.finalUrl,
        redirectCount: r.redirectCount,
        contentType,
        quality,
        reason: r.status !== 200
          ? `HTTP ${r.status}`
          : isHtml
            ? 'HTML returned instead of text resource'
            : !body.trim()
              ? 'Empty response'
              : null
      };
    } catch (error) {
      return { path, status: 'not_tested', found: null, error: error.message };
    }
  }));
}

export function contentEntity(pages, host) {
  const normalizedHost = String(host || "").toLowerCase().replace(/^www\./, "");
  const brand = normalizedHost.split(".")[0].replace(/-/g, " ").toLowerCase(),
    groups = (k) => {
      const m = {};
      for (const p of pages) if (p[k]) (m[p[k]] ??= []).push(p.url);
      return Object.values(m).filter((a) => a.length > 1);
    };
  return {
    status: pages.length ? "tested" : "not_tested",
    pagesAnalyzed: pages.length,
    meanWordCount: pages.length
      ? Math.round(
          pages.reduce((s, p) => s + (p.wordCount || 0), 0) / pages.length,
        )
      : null,
    pagesUnder100Words: pages
      .filter((p) => p.wordCount > 0 && p.wordCount < 100)
      .map((p) => p.url),
    duplicateTitleGroups: groups("title"),
    duplicateDescriptionGroups: groups("metaDescription"),
    brandToken: brand,
    titlesContainingBrand: pages.filter((p) =>
      (p.title || "").toLowerCase().includes(brand),
    ).length,
    note: "Heuristic only; not semantic/factual entity verification.",
  };
}
export function issuesFor(pages) {
  const out = [],
    ok = pages.filter((p) => p.fetchStatus === "success"),
    add = (category, severity, title, description, urls, recommendation) =>
      out.push({
        category,
        severity,
        title,
        description,
        affectedUrls: urls,
        evidence: { count: urls.length },
        recommendation,
      }),
    find = (f) => ok.filter(f).map((p) => p.url);
  let u = find((p) => !p.title);
  if (u.length)
    add(
      "technical",
      "high",
      "Missing page titles",
      "HTML pages have no title.",
      u,
      "Add unique descriptive title elements.",
    );
  u = find((p) => !p.metaDescription);
  if (u.length)
    add(
      "content",
      "medium",
      "Missing meta descriptions",
      "No meta description extracted.",
      u,
      "Add useful page-specific descriptions.",
    );
  u = find((p) => !p.headings?.h1?.length);
  if (u.length)
    add(
      "content",
      "medium",
      "Missing H1 heading",
      "No H1 found.",
      u,
      "Add a clear primary heading.",
    );
  u = find((p) => !p.canonical);
  if (u.length)
    add(
      "technical",
      "low",
      "Missing canonical link",
      "No canonical link extracted.",
      u,
      "Add an appropriate canonical URL.",
    );
  u = ok.filter((p) => p.images?.some((i) => !i.hasAlt)).map((p) => p.url);
  if (u.length)
    add(
      "content",
      "medium",
      "Images missing alt attributes",
      "At least one image lacks non-empty alt text.",
      u,
      "Add descriptive alt text to informative images.",
    );
  u = find((p) => (p.robotsMeta || "").toLowerCase().includes("noindex"));
  if (u.length)
    add(
      "technical",
      "high",
      "Noindex directive detected",
      "Robots meta contains noindex.",
      u,
      "Confirm exclusion is intentional; remove noindex where indexing is intended.",
    );
  return out;
}
