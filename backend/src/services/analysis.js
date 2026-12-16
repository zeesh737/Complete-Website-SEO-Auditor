import { getFollowingRedirects } from "./http.js";
const TYPES = [
  "Organization",
  "Person",
  "WebSite",
  "SoftwareApplication",
  "Product",
  "Article",
  "BreadcrumbList",
];
const SCHEMA_PROPERTY_RULES = {
  Organization: { required: ["name", "url"], recommended: ["description", "logo", "sameAs"] },
  WebSite: { required: ["name", "url"], recommended: ["description", "publisher"] },
  Product: { required: ["name"], recommended: ["description", "image", "offers.price", "offers.priceCurrency", "offers.availability"] },
  Article: { required: ["headline", "author", "datePublished"], recommended: ["image", "dateModified", "publisher"] },
  BreadcrumbList: { required: ["itemListElement"], recommended: ["itemListElement.position", "itemListElement.name", "itemListElement.item"] },
};
function schemaNodes(value, out = []) {
  if (Array.isArray(value)) value.forEach((item) => schemaNodes(item, out));
  else if (value && typeof value === "object") {
    const rawTypes = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
    for (const rawType of rawTypes) {
      if (typeof rawType === "string") out.push({ type: rawType.split("/").pop(), value });
    }
    Object.values(value).forEach((child) => {
      if (child && typeof child === "object") schemaNodes(child, out);
    });
  }
  return out;
}
function hasSchemaPath(value, path) {
  const [key, ...rest] = path.split(".");
  const member = value?.[key];
  if (rest.length) {
    const members = Array.isArray(member) ? member : [member];
    return members.some((item) => hasSchemaPath(item, rest.join(".")));
  }
  return Array.isArray(member) ? member.length > 0 : member !== undefined && member !== null && member !== "";
}
export function schemas(pages) {
  const map = Object.fromEntries(TYPES.map((t) => [t, []]));
  const instances = Object.fromEntries(Object.keys(SCHEMA_PROPERTY_RULES).map((t) => [t, []]));
  const bad = [];
  const nodes = [];
  for (const p of pages)
    for (const s of p.structuredData || []) {
      if (s.parseError) {
        bad.push(p.url);
        continue;
      }
      for (const node of schemaNodes(s)) {
        nodes.push({ ...node, url: p.url });
        if (map[node.type]) map[node.type].push(p.url);
        if (instances[node.type]) instances[node.type].push({ url: p.url, value: node.value });
      }
    }
  const propertyValidation = Object.entries(SCHEMA_PROPERTY_RULES).map(([type, rules]) => {
    const values = instances[type];
    const pagesByUrl = new Map();
    for (const instance of values) {
      const missingRequired = rules.required.filter((property) => !hasSchemaPath(instance.value, property));
      const missingRecommended = rules.recommended.filter((property) => !hasSchemaPath(instance.value, property));
      const entry = pagesByUrl.get(instance.url) || { url: instance.url, instances: 0, missingRequired: [], missingRecommended: [] };
      entry.instances++;
      entry.missingRequired = [...new Set([...entry.missingRequired, ...missingRequired])];
      entry.missingRecommended = [...new Set([...entry.missingRecommended, ...missingRecommended])];
      pagesByUrl.set(instance.url, entry);
    }
    const pageResults = [...pagesByUrl.values()];
    return {
      type,
      foundInstances: values.length,
      required: rules.required,
      recommended: rules.recommended,
      completeInstances: values.filter(({ value }) => rules.required.every((property) => hasSchemaPath(value, property))).length,
      missingRequired: [...new Set(pageResults.flatMap((page) => page.missingRequired))],
      missingRecommended: [...new Set(pageResults.flatMap((page) => page.missingRecommended))],
      pages: pageResults,
    };
  });
  const identities = new Map(nodes.filter(node => node.value["@id"]).map(node => [node.value["@id"], node.type]));
  const publisherPages = nodes.filter(node => ["WebSite", "SoftwareApplication"].includes(node.type)).filter(node => {
    return ["publisher", "creator", "author"].some(key => {
      const refs = Array.isArray(node.value[key]) ? node.value[key] : [node.value[key]];
      return refs.some(ref => {
        const type = ref?.["@type"] || identities.get(ref?.["@id"] || ref);
        return ["Person", "Organization", "Corporation", "LocalBusiness"].includes(type);
      });
    });
  }).map(node => node.url);
  return {
    publisherIdentity: { found: publisherPages.length > 0 || Boolean(map.Organization.length), urls: [...new Set([...publisherPages, ...map.Organization])] },
    websiteNames: [...new Set(instances.WebSite.map(node => node.value.name).filter(name => typeof name === "string" && name.trim()))],
    types: Object.fromEntries(
      Object.entries(map).map(([k, v]) => [
        k,
        { found: !!v.length, urls: [...new Set(v)] },
      ]),
    ),
    propertyValidation,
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

export function contentEntity(pages, host, schemaSummary = null) {
  const normalizedHost = String(host || "").toLowerCase().replace(/^www\./, "");
  const brand = (schemaSummary?.websiteNames?.[0] || normalizedHost.split(".")[0].replace(/-/g, " ")).toLowerCase().trim(),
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
      "At least one image has no alt attribute. Decorative images can use an empty alt attribute.",
      u,
      'Describe informative images and use alt="" for decorative images.',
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
