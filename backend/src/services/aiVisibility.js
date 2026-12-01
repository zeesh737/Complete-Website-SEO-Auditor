const issue = (
  severity,
  title,
  description,
  evidence,
  recommendation,
  steps,
  effort,
  impact,
) => ({
  category: "ai_visibility",
  severity,
  title,
  description,
  evidence,
  recommendation,
  implementationSteps: steps,
  effort,
  impact,
  scoreImpact: impact === "high" ? 8 : impact === "medium" ? 4 : 2,
  verification:
    "Re-run the audit after publishing the change and compare the cited evidence.",
});

export function evaluateAIVisibility({
  pages,
  robots,
  bots,
  resources,
  schemaSummary,
  entity,
  mentions,
  renderingDiff,
}) {
  const checks = [];
  const recommendations = [];
  const addCheck = (name, passed, tested, weight = 1, evidence = null) =>
    checks.push({ name, passed: !!passed, tested: !!tested, weight, evidence });
  const success = pages.filter((p) => p.fetchStatus === "success");
  const oai = bots.find((b) => b.userAgent === "OAI-SearchBot");
  const gpt = bots.find((b) => b.userAgent === "GPTBot");
  addCheck(
    "OAI-SearchBot crawl policy",
    oai?.allowed,
    oai?.status === "tested",
    3,
    oai || null,
  );
  addCheck(
    "GPTBot training crawler policy disclosed",
    gpt?.allowed,
    gpt?.status === "tested",
    1,
    gpt || null,
  );

  const llms = resources.find((r) => r.path === "/llms.txt");
  const llmsFull = resources.find((r) => r.path === "/llms-full.txt");
  addCheck(
    "llms.txt discoverability",
    llms?.found,
    llms?.status === "tested",
    2,
    llms || null,
  );
  addCheck(
    "llms-full.txt discoverability",
    llmsFull?.found,
    llmsFull?.status === "tested",
    1,
    llmsFull || null,
  );
  const llmsQuality = llms?.quality || null;
  const llmsStructured = !!llmsQuality && llmsQuality.headingCount > 0 && llmsQuality.internalLinkCount >= 3;
  addCheck(
    "llms.txt has sections and links to site content",
    llmsStructured,
    llms?.status === "tested" && llms?.found === true,
    2,
    llmsQuality,
  );
  if (llms?.status === "tested" && !llms.found)
    recommendations.push(
      issue(
        "medium",
        "Publish an llms.txt file",
        "No llms.txt resource was found at the site root. This file can provide AI systems with a concise, curated map of important site content; it is a discovery aid, not a ranking guarantee.",
        llms,
        "Create /llms.txt with a short company description and links to authoritative pages.",
        [
          "Describe the organization and what it offers in plain language.",
          "Link to key product/service, about, pricing, documentation, support and policy pages.",
          "Use absolute canonical URLs and keep the file current.",
          "Return HTTP 200 with a text content type.",
        ],
        "low",
        "high",
      ),
    );
  if (llms?.status === "tested" && llms.found && !llmsStructured)
    recommendations.push(
      issue(
        "medium",
        "Improve llms.txt sections and internal links",
        "The llms.txt resource is reachable, but it has limited structure or fewer than three links to pages on this site. This is a content quality heuristic, not a platform requirement.",
        llmsQuality,
        "Organize the file into useful sections and link to authoritative pages on your site.",
        [
          "Add a concise organization or product summary at the top.",
          "Use headings for products, documentation, support and key resources.",
          "Link to at least three canonical, public pages that provide useful detail.",
          "Keep links current and ensure the destination pages are publicly crawlable.",
        ],
        "low",
        "medium",
      ),
    );
  if (llmsFull?.status === "tested" && !llmsFull.found)
    recommendations.push(
      issue(
        "low",
        "Consider publishing llms-full.txt",
        "A fuller machine-readable content index was not found. This is optional and should complement, not replace, accessible HTML pages and XML sitemaps.",
        llmsFull,
        "Publish a curated expanded resource only if you can keep it accurate and current.",
        [
          "Include canonical URLs and concise factual summaries.",
          "Avoid duplicating stale or contradictory content.",
          "Keep sensitive, private and gated information out.",
        ],
        "medium",
        "low",
      ),
    );
  if (oai?.status === "tested" && oai.allowed === false)
    recommendations.push(
      issue(
        "high",
        "OAI-SearchBot is disallowed",
        "The published robots.txt policy disallows OAI-SearchBot on the homepage. This can prevent ChatGPT search from retrieving public pages.",
        oai,
        "Review robots.txt and allow OAI-SearchBot on public pages you want eligible for search discovery.",
        [
          "Inspect User-agent: OAI-SearchBot rules.",
          "Remove conflicting Disallow rules or add a specific Allow rule for intended public paths.",
          "Keep private, account and checkout paths restricted.",
          "Re-run the audit to verify the effective policy.",
        ],
        "low",
        "high",
      ),
    );
  if (oai?.status === "not_tested")
    recommendations.push(
      issue(
        "medium",
        "AI search crawler access is unverified",
        "robots.txt could not be retrieved or parsed, so OAI-SearchBot access cannot be confirmed.",
        oai,
        "Make robots.txt reliably available and explicitly document intended AI search crawler access.",
        [
          "Return a valid robots.txt at the origin root.",
          "Add explicit rules for OAI-SearchBot and other relevant crawlers.",
          "Ensure CDN/WAF rules do not unintentionally block legitimate crawlers.",
        ],
        "low",
        "medium",
      ),
    );

  const org = schemaSummary?.types?.Organization?.found;
  const website = schemaSummary?.types?.WebSite?.found;
  const product = schemaSummary?.types?.Product?.found;
  addCheck(
    "Organization entity structured data",
    org,
    success.length > 0,
    2,
    schemaSummary?.types?.Organization || null,
  );
  addCheck(
    "WebSite structured data",
    website,
    success.length > 0,
    1,
    schemaSummary?.types?.WebSite || null,
  );
  addCheck(
    "Product structured data",
    product,
    success.some((p) => /product/i.test(p.url)),
    1,
    schemaSummary?.types?.Product || null,
  );
  if (success.length && !org)
    recommendations.push(
      issue(
        "high",
        "Add Organization structured data",
        "No Organization JSON-LD was detected in the crawled pages. Clear organization identity signals help search and AI systems disambiguate the company and connect its official properties.",
        schemaSummary?.types?.Organization || {},
        "Add accurate Organization JSON-LD to the homepage or a consistent site-wide location.",
        [
          "Use the correct Organization subtype where applicable.",
          "Provide name, url, logo, description and sameAs links to official profiles.",
          "Add contactPoint and address only when accurate and publicly intended.",
          "Keep values consistent with visible page content and other authoritative profiles.",
        ],
        "medium",
        "high",
      ),
    );
  if (success.length && !website)
    recommendations.push(
      issue(
        "medium",
        "Add WebSite structured data",
        "No WebSite JSON-LD was detected. A canonical website entity can reinforce the relationship between the domain, organization and site name.",
        schemaSummary?.types?.WebSite || {},
        "Add valid WebSite JSON-LD with the canonical site URL and name.",
        [
          "Use the canonical homepage URL.",
          "Add a SearchAction only if the site genuinely supports that search URL.",
          "Validate JSON-LD syntax and ensure it matches visible content.",
        ],
        "low",
        "medium",
      ),
    );
  if (success.some((p) => /product/i.test(p.url)) && !product)
    recommendations.push(
      issue(
        "medium",
        "Add Product structured data to product pages",
        "No Product schema was detected on the crawled product URLs. Product identity, offers and availability may be harder for machines to interpret consistently.",
        schemaSummary?.types?.Product || {},
        "Add accurate Product and Offer properties to relevant product detail pages.",
        [
          "Include name, image, description and SKU/GTIN where available.",
          "Include price, currency and availability only when current.",
          "Keep structured data synchronized with visible product information.",
        ],
        "medium",
        "medium",
      ),
    );

  for (const validation of schemaSummary?.propertyValidation || []) {
    if (!validation.foundInstances) continue;
    const requiredMissing = validation.missingRequired || [];
    const recommendedMissing = validation.missingRecommended || [];
    addCheck(
      `${validation.type} schema required properties`,
      requiredMissing.length === 0,
      true,
      validation.type === "Organization" || validation.type === "Product" ? 2 : 1,
      { foundInstances: validation.foundInstances, missingRequired: requiredMissing, missingRecommended: recommendedMissing },
    );
    if (requiredMissing.length || recommendedMissing.length) {
      const missing = [...requiredMissing.map((name) => `required: ${name}`), ...recommendedMissing.map((name) => `recommended: ${name}`)];
      recommendations.push(issue(
        requiredMissing.length ? "medium" : "low",
        `${validation.type} schema is missing properties`,
        `The audit found ${validation.foundInstances} ${validation.type} schema instance${validation.foundInstances === 1 ? "" : "s"}, with ${requiredMissing.length} required and ${recommendedMissing.length} recommended properties missing. These checks are practical completeness guidance; confirm each property is accurate for your content before publishing it.`,
        { type: validation.type, missingRequired: requiredMissing, missingRecommended: recommendedMissing, pages: validation.pages },
        `Review the ${validation.type} JSON-LD and add accurate values for ${missing.slice(0, 8).join(", ")}.`,
        [
          "Open the JSON-LD on each affected page and confirm it matches visible page content.",
          `Add the missing ${validation.type} properties only when the values are accurate and current.`,
          "Validate the JSON-LD syntax and rerun the audit after publishing.",
        ],
        "low",
        requiredMissing.length ? "medium" : "low",
      ));
    }
  }

  const avgWords = entity?.meanWordCount ?? 0;
  const thin = entity?.pagesUnder100Words || [];
  addCheck(
    "Substantive crawlable page content",
    success.length > 0 && avgWords >= 250,
    success.length > 0,
    2,
    { meanWordCount: avgWords, thinPageCount: thin.length },
  );
  const brandToken = entity?.brandToken;
  const branded = success.filter(
    (p) =>
      brandToken &&
      ((p.title || "").toLowerCase().includes(brandToken) ||
        (p.metaDescription || "").toLowerCase().includes(brandToken)),
  ).length;
  addCheck(
    "Consistent brand/entity references",
    branded > 0,
    success.length > 0,
    1,
    { pagesWithBrandInMetadata: branded, pagesAnalyzed: success.length },
  );
  if (success.length && avgWords < 250)
    recommendations.push(
      issue(
        "medium",
        "Strengthen substantive, answer-oriented page content",
        "The average crawled page has relatively little extractable text. AI answer systems need accessible, specific information to understand what the organization does and answer questions accurately.",
        { meanWordCount: avgWords, thinPages: thin.slice(0, 20) },
        "Expand priority pages with original, specific information that directly answers customer questions.",
        [
          "Prioritize homepage, core service/product pages, about page and key guides.",
          "Explain who the offering is for, what it does, differentiators, limitations and practical details.",
          "Use descriptive headings, concise definitions, examples, FAQs and supporting evidence where useful.",
          "Keep important facts in crawlable HTML rather than images, tabs that never render, or client-only content.",
        ],
        "medium",
        "high",
      ),
    );
  if (success.length && branded === 0)
    recommendations.push(
      issue(
        "low",
        "Improve consistent organization naming",
        "The detected domain-derived brand token was not found in crawled page titles or descriptions. This heuristic is not a brand-identity verdict, but consistent naming helps entity resolution.",
        { brandToken, pagesAnalyzed: success.length },
        "Use the official organization name consistently in visible page copy, metadata and structured data.",
        [
          "Define one canonical public-facing organization name.",
          "Use it naturally on the homepage and About page.",
          "Align Organization schema and official social profiles.",
        ],
        "low",
        "medium",
      ),
    );
  if (mentions?.status === "tested" && !(mentions.results || []).length)
    recommendations.push(
      issue(
        "medium",
        "Build corroborating third-party brand references",
        "The configured external search provider returned no off-site brand mentions for the domain query. Search coverage depends on provider/index quality and does not prove that no mentions exist.",
        mentions,
        "Earn accurate, independent references from relevant authoritative publications, partners and industry directories.",
        [
          "Create a clear press/about information page with verifiable facts.",
          "Pursue relevant expert commentary, partner listings and editorial coverage.",
          "Keep company profiles consistent and avoid paid or fabricated citations.",
        ],
        "high",
        "high",
      ),
    );
  addCheck(
    "Independent brand references",
    (mentions?.results || []).length > 0,
    mentions?.status === "tested",
    1,
    {
      resultCount: mentions?.results?.length ?? null,
      status: mentions?.status || "not_tested",
    },
  );

  const renderingTested = renderingDiff?.status === "tested";
  addCheck(
    "Important page content is available in raw HTML",
    !renderingDiff?.heavilyClientRendered,
    renderingTested,
    2,
    renderingDiff || { status: "not_tested" },
  );
  if (renderingTested && renderingDiff.heavilyClientRendered) {
    recommendations.push(issue(
      "medium",
      "Important page content appears after JavaScript rendering",
      "The browser found substantially more visible text in the rendered page than in the original HTML response. Some crawlers may see less content when essential information depends on JavaScript.",
      renderingDiff,
      "Make the page’s main facts, links and headings available in server-rendered HTML where practical.",
      [
        "Server-render the main heading, product or service details, and primary navigation links.",
        "Keep JavaScript for enhancement while preserving useful HTML if scripts do not run.",
        "Compare the page source with the rendered DOM after publishing the change.",
      ],
      "medium",
      "medium",
    ));
  }

  const tested = checks.filter((c) => c.tested);
  const possible = tested.reduce((s, c) => s + c.weight, 0);
  const earned = tested.reduce((s, c) => s + (c.passed ? c.weight : 0), 0);
  const score = possible ? Math.round((earned / possible) * 1000) / 10 : null;
  const priority = { high: 0, medium: 1, low: 2 };
  recommendations.sort(
    (a, b) =>
      priority[a.severity] - priority[b.severity] ||
      b.scoreImpact - a.scoreImpact,
  );
  return {
    score,
    checks,
    testedChecks: tested.length,
    totalChecks: checks.length,
    coveragePercent: checks.length ? Math.round((tested.length / checks.length) * 100) : 0,
    recommendations,
    note: "Heuristic AI-readiness score based on observable public signals. It does not measure actual citations, rankings, model training inclusion, or guarantee visibility in any AI product.",
  };
}
