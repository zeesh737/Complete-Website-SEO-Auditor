import "dotenv/config";
const parse = (s, d) => {
  try {
    return JSON.parse(s || "");
  } catch {
    return d;
  }
};
const defaultWeights = {
  ai_visibility: 60,
  ai_crawler: 10,
  ai_discovery: 8,
  entity: 7,
  structured_data: 5,
  brand_authority: 5,
  technical: 3,
  performance: 2,
  content: 0,
};
const suppliedWeights = {
  ...defaultWeights,
  ...parse(process.env.SCORING_WEIGHTS, {}),
};
const nonAi = Object.entries(suppliedWeights).filter(
  ([key, value]) => key !== "ai_visibility" && Number(value) > 0,
);
const nonAiTotal = nonAi.reduce((sum, [, value]) => sum + Number(value), 0);
// Reserve 60% of the available overall weighting for the dedicated AI visibility score.
const scoringWeights = {
  ai_visibility: 60,
  ...Object.fromEntries(
    nonAi.map(([key, value]) => [
      key,
      nonAiTotal ? (Number(value) / nonAiTotal) * 40 : 0,
    ]),
  ),
};
export const cfg = {
  port: +(process.env.PORT || 8000),
  mongo:
    process.env.MONGODB_URI ||
    process.env.MONGO_URI ||
    "mongodb://mongo:27017/website_seo_audit",
  token: process.env.INTERNAL_API_TOKEN || "dev-token",
  privateHealthToken: process.env.PRIVATE_HEALTH_TOKEN || "",
  origin: process.env.DASHBOARD_ORIGIN || "http://localhost:3000",
  maxPages: Math.min(10, Math.max(1, +(process.env.MAX_CRAWL_PAGES || 10))),
  timeout: Math.min(30000, Math.max(1000, +(process.env.REQUEST_TIMEOUT_MS || 30000))),
  accessibilityCacheHours: Math.max(1, +(process.env.ACCESSIBILITY_CACHE_HOURS || 24)),
  auditRateLimitPerHour: Math.min(100, Math.max(1, +(process.env.AUDIT_RATE_LIMIT_PER_HOUR || 20))),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || '',
  delay: +(process.env.CRAWL_DELAY_MS || 100),
  crawlConcurrency: Math.min(
    8,
    Math.max(1, +(process.env.CRAWL_CONCURRENCY || 5)),
  ),
  ua: process.env.CRAWLER_USER_AGENT || "WebsiteSEOAIAuditBot/1.0",
  psi: process.env.PAGESPEED_API_KEY || "",
  crux: process.env.CRUX_API_KEY || "",
  accessibilityBrowserWsEndpoint: process.env.ACCESSIBILITY_BROWSER_WS_ENDPOINT || "",
  searchUrl: process.env.SEARCH_API_URL || "",
  searchKey: process.env.SEARCH_API_KEY || "",
  weights: scoringWeights,
};
