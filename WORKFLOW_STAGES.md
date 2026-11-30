# Audit and diagnostics workflow

## Website audit stages
1. URL/hostname validation and public IP checks.
2. robots.txt retrieval and policy parsing.
3. XML sitemap/index discovery.
4. Same-host robots-aware crawl, maximum 100 pages.
5. Metadata, headings, canonical, robots, status, images, links and JSON-LD extraction.
6. Technical SEO checks.
7. Organization, WebSite, SoftwareApplication, Product, Article and BreadcrumbList structured data checks.
8. OAI-SearchBot, GPTBot, Googlebot, Bingbot, Claude-SearchBot, ClaudeBot and PerplexityBot robots policy checks.
9. llms.txt, llms-full.txt, ai-plugin.json and ai.txt discovery.
10. Google PageSpeed mobile and desktop checks when configured.
11. Content/entity heuristics.
12. External brand/product search adapter when configured.
13. AI visibility evaluation: crawler access, AI resource discoverability, entity identity, structured data, content substance and independent brand references.
14. Prioritized AI recommendations with evidence, implementation steps, effort, heuristic score impact and verification guidance.
15. Weighted score calculation using tested checks only; AI visibility is the dominant component.
16. MongoDB persistence and dashboard presentation.

## Infrastructure diagnostics
- API health, API metadata, endpoint catalogue, recent response codes, latency percentiles and selected response headers.
- Runtime/container OS, Node version, CPU count/model, load average, memory, disk, process memory and uptime.
- MongoDB connectivity, database stats, collection document counts, storage and index metrics; privileged server metrics only when permitted.
- MongoDB-backed queue connectivity/memory and MongoDB job queue waiting, active, completed, failed, delayed and paused counts.
- API process/dependency state and worker heartbeat.

Infrastructure diagnostics are operational health metrics and do not affect the website's AI visibility score. The AI score is a heuristic and does not guarantee ranking, citations or inclusion in any model.
