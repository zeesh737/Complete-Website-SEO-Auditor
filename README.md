# Website SEO & AI Visibility Audit — Node.js + MongoDB

A website auditing platform covering technical SEO, AI visibility, Lighthouse performance, page accessibility and audit history.

Technical SEO reports also inspect a bounded sample of internal/external links and redirect hops, identify sitemap URLs without internal links, validate social-card metadata and image responses, review hreflang and pagination relationships, inspect selected response-security headers and mixed content, and flag likely duplicate text/canonical chains. The dashboard renders search and social metadata previews from the crawl. These checks are bounded and heuristic; skipped checks and limits are included in the report.

The project is designed to run locally with Docker Compose. The dashboard is available at http://localhost:3000.

## Pluggable audit lenses

The SEO analyzer is the default lens and its existing checks remain available. Audit requests may also select the Accessibility lens; selected lenses analyze the same bounded crawl and are stored on the audit record. Existing records without a lens field are treated as SEO audits.

The Accessibility Buddy includes an owner report with findings, evidence and code suggestions, plus a “Check for me” view for five access profiles and common tasks. It combines static document checks with optional rendered Playwright + axe checks. It does not claim full WCAG conformance. Every report states: “Automated check, not a guarantee. Some problems can only be found by people using the site.” A “What we could not test” list identifies limits such as unconfigured browser checks, manual screen-reader review and task completion.

The user-mode endpoint does not save a name, identity, or profile choices to audit history. A hashed URL/task/profile key caches the result for 24 hours by default. An optional Claude API integration reviews up to four informative image alternatives; without a key, basic missing-alt checks still run. All API responses are validated with Zod. Audit submissions are limited to 20 per IP per hour by default using a hashed IP counter. Set `AUDIT_RATE_LIMIT_PER_HOUR` to change the cap (1–100).

Run the additive MongoDB migration after deploying the new version:

```bash
node backend/scripts/migrateLensFields.js
```

It backfills missing lens values to `seo` and creates TTL indexes for the cache and rate-limit collections. It does not delete existing audits or reports.

## Stack
- Node.js 22 + Express API
- MongoDB 7 + Mongoose
- MongoDB-backed durable audit queue (no Redis or BullMQ)
- Separate Node.js worker process
- Next.js dashboard
- Docker Compose

## Local setup

1. Copy the example environment file:

   ```bash
   cp .env.example .env
   ```

2. Set `INTERNAL_API_TOKEN` to a long random value.
3. Set `PRIVATE_HEALTH_TOKEN` to a separate long random value. This protects the private diagnostics URL.
4. Configure `PAGESPEED_API_KEY`, `SEARCH_API_URL` and `SEARCH_API_KEY` if required.
5. Optional: configure `ACCESSIBILITY_BROWSER_WS_ENDPOINT` with a trusted remote Playwright Chromium WebSocket endpoint to enable rendered DOM, axe, viewport and keyboard checks. Keep it backend-only. Without it, static document checks still run and rendered-only checks appear under “What we could not test.”
6. Optional: set `ANTHROPIC_API_KEY` to enable sampled image alt-text quality review. The key is used only on the backend.
6. Start the application:

   ```bash
   docker compose up --build -d
   ```

7. Open:
   - Dashboard: http://localhost:3000
   - Basic API liveness: http://localhost:8001/api/health
   - Private diagnostics: `http://localhost:3000/api/private-health/<PRIVATE_HEALTH_TOKEN>`
   - MongoDB Compass: `mongodb://localhost:27018`

The API and worker use `mongodb://mongo:27017/website_seo_audit` inside Docker. The host-mapped MongoDB port `27018` is only for tools running on the host.

## Services

| Service | Purpose |
|---|---|
| `dashboard` | Next.js user interface and same-origin API proxy |
| `api` | Express API, audit submission, history and token-protected private diagnostics |
| `worker` | Persistent MongoDB queue consumer and audit execution |
| `mongo` | Audit data, queue records and worker heartbeats |

There is no Redis service or Redis environment variable. The local `.env` file is used by Docker Compose but is excluded from Git via `.gitignore`; keep it private and never commit it. The worker is a separate persistent process; running only the dashboard and API will leave jobs queued.

## MongoDB-backed queue

Audit jobs are stored in the `AuditJob` collection. The worker polls MongoDB and atomically claims jobs using `findOneAndUpdate`, preventing two workers from claiming the same job.

Queue records include:
- Audit ID and website URL
- Queued/processing/completed/failed state
- Attempt count and retry limit
- Next eligible processing time
- Worker ID and lease expiry
- Last error and timestamps

A worker heartbeat is stored in `WorkerHeartbeat`. Processing jobs receive renewable leases so a job can be reclaimed if a worker disappears. The default retry limit is two attempts.

Relevant worker settings:

```env
WORKER_POLL_INTERVAL_MS=1500
AUDIT_JOB_LEASE_MS=900000
```

The lease should be longer than the expected audit duration; the worker renews it while processing.

## API example

```bash
curl -X POST http://localhost:8001/api/audits \
  -H 'Content-Type: application/json' \
  -H 'x-api-token: your-token' \
  -d '{"websiteUrl":"https://example.com"}'
```

The API validates the submitted URL, creates an audit record, inserts a MongoDB queue job and returns HTTP 202. The worker processes the job asynchronously.

## Audit workflow — 16 stages

1. URL/hostname validation and public IP checks: `services/security.js`
2. robots.txt discovery: `services/discovery.js`
3. XML sitemap/index discovery: `services/discovery.js`
4. Same-host robots-aware crawl, maximum 100 URLs: `services/crawler.js`
5. Metadata, headings, canonical, robots, status, images, links and JSON-LD extraction: `services/crawler.js`
6. Technical SEO checks: `services/analysis.js`
7. Organization, WebSite, SoftwareApplication, Product, Article and BreadcrumbList structured data: `services/analysis.js`
8. OAI-SearchBot, GPTBot, Googlebot, Bingbot, Claude-SearchBot, ClaudeBot and PerplexityBot policy: `services/discovery.js`
9. llms.txt, llms-full.txt, ai-plugin.json and ai.txt: `services/analysis.js`
10. Google PageSpeed mobile and desktop: `services/external.js`
11. Content/entity heuristics: `services/analysis.js`
12. External brand/product search adapter: `services/external.js`
13. Configurable weighted scoring, tested checks only: `services/scoring.js`
14. Evidence-backed prioritized issues: `services/analysis.js`
15. MongoDB persistence: `models.js` and `services/audit.js`
16. Interactive dashboard: `dashboard/app/page.js`

## AI visibility scoring

AI visibility is the primary website score and receives 60% of the overall scoring weight. The remaining 40% is distributed across other configured categories.

The audit evaluates observable signals including AI crawler robots policy, AI discovery resources, structured data, entity consistency, crawlable content and configured independent brand references.

AI discovery checks inspect `llms.txt` content structure as well as availability, including Markdown headings and unique internal links. The brand-name heuristic removes a leading `www.` before deriving a domain token. These remain readiness heuristics; configured model/provider citation tracking is not included.

Recommendations include evidence, severity, implementation steps, effort, heuristic potential score impact and verification guidance.

The AI visibility score is a heuristic readiness score. It is not a measurement of actual citations, model training inclusion, rankings or guaranteed visibility in ChatGPT, Gemini, Claude, Perplexity or other AI products. Robots policy does not prove a crawler actually visited the site.

## PageSpeed Insights

Mobile and Desktop tests request all four Lighthouse categories:
- `performance`
- `accessibility`
- `best-practices`
- `seo`

Available metrics include FCP, LCP, Speed Index, TBT, CLS, INP and server response time. The dashboard also displays Lighthouse opportunities, diagnostics and affected resources where returned by the API. Unavailable results remain unavailable rather than being fabricated.

When `CRUX_API_KEY` is configured, audits also request up to 26 weekly CrUX History API periods (about six months) for the same URL or origin used by the current field-data lookup. The dashboard shows a selectable metric trend and an accessible values table; PDF, Markdown and shared client reports include the trend summary and data source. Each point represents an overlapping 28-day rolling window, so adjacent weekly points are not independent measurements. Historical data may be partial or unavailable when Google has insufficient eligible visits.

## External search adapter

`SEARCH_API_URL` should accept a query and bearer authentication, returning:

```json
{
  "results": [
    {
      "title": "Example",
      "url": "https://example.com/reference",
      "snippet": "Example result"
    }
  ]
}
```

## Private health URL

The dashboard does not display infrastructure diagnostics. Use the private URL directly:

```text
https://YOUR-DASHBOARD-DOMAIN/api/private-health/YOUR_PRIVATE_HEALTH_TOKEN
```

For local Docker, use `http://localhost:3000/api/private-health/<PRIVATE_HEALTH_TOKEN>`. The API checks the token in constant time, returns `404` for an invalid or unset token, and marks the response `no-store`, `noindex` and `no-referrer`. The URL is a bearer secret: anyone who obtains it can view the diagnostics. Keep `PRIVATE_HEALTH_TOKEN` separate from `INTERNAL_API_TOKEN`, store it in the API service's environment, and do not commit or share the complete URL. The normal `/api/health` route returns only a minimal liveness status for Docker and hosting probes.

Private diagnostics describe the API container/runtime, not the physical host. MongoDB privileged statistics depend on database permissions.

## Dashboard

The dashboard includes:
- AI Visibility Audit
- Accessibility Audit
- Audit History with score and issue comparisons between runs for the same website
- Issue tracking with persistent open, fixed and ignored statuses

The dashboard server proxies API requests and keeps the internal API token out of browser JavaScript. The Reset action clears the current audit view without deleting historical audit records.

## Local worker operations

Check service status:

```bash
docker compose ps
```

Follow worker logs:

```bash
docker compose logs -f worker
```

Expected startup message:

```text
[worker] MongoDB-backed audit worker ready
```

Check all logs:

```bash
docker compose logs -f api worker dashboard mongo
```

Rebuild after code changes:

```bash
docker compose up --build -d
```

## Git and local deployment

Keep source changes in this repository. Docker Compose builds the dashboard, API and worker locally and stores audits in the MongoDB volume. After committing changes, push the current branch with `git push origin <branch-name>`. The local Docker deployment is independent from GitHub; Git is used to share and version the source.

For production, Vercel hosts the dashboard and Render hosts the API as a free web service. The API runs the MongoDB queue consumer in the same process, so no paid Render Background Worker is needed. See [render-worker.yaml](render-worker.yaml) and the [free Render deployment guide](DEPLOY_RENDER_WORKER.md). Render free services can sleep after inactivity, so the first request may be slow and an audit can pause if the dashboard stops polling for a long time.

Keep secrets in the ignored `.env` file or a hosting provider's secret settings. Never commit `.env`.

## Security and evidence standards

- Public IP checks reject URLs resolving to non-public IP addresses.
- HTTP redirects are disabled to avoid redirect-based SSRF.
- The crawler respects robots.txt and does not bypass authentication, paywalls, WAFs or rate limits.
- JSON-LD parsing is not Rich Results validation.
- Content/entity analysis is heuristic.
- Unavailable checks remain `not_tested`; no fabricated metrics are generated.

## License

Add the project's chosen license before public distribution.

### Private infrastructure health page

Open `/infra-health` to view the runtime, MongoDB, audit queue and worker diagnostics. The page is password protected; the local default is `infrahealth`. Set `INFRA_HEALTH_PASSWORD` in the deployment environment to change it. The dashboard service also needs the same `PRIVATE_HEALTH_TOKEN` configured on the API service so it can retrieve diagnostics without exposing that token in the browser.

### User-specific audit history

Audit history is scoped to a private, browser-specific identity. Visitors do not need to register or provide a password, and their audit history is isolated from other browser profiles. The owner-only `/audit-history` page combines all saved AI visibility and accessibility audits; its local default password is `audithistory`, configurable with `AUDIT_HISTORY_ADMIN_PASSWORD`. Earlier records without an owner identity remain visible in that owner-only page as legacy records.

Normal visitors now see only their own audits. A private per-browser ID is stored in an HttpOnly cookie, so no account or password prompt is required. The all-user owner view is at `/audit-history`; enter the configured owner password to view combined AI visibility and accessibility history and delete records. Existing records created before browser identities were added are labeled as earlier records in this view. Running AI audits cannot be deleted until processing finishes.

## Audit intelligence workspace

Completed SEO audits include a searchable page explorer, captured HTML evidence, interactive severity charts, competitor comparisons and Markdown developer-task exports. Run a new audit to collect HTML snippets. Page scores summarize six basic HTML checks and do not establish search-engine indexing.
