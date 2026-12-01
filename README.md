# Website SEO & AI Visibility Audit — Node.js + MongoDB

A website auditing platform covering technical SEO, AI visibility, Lighthouse performance, audit history and infrastructure diagnostics.

Technical SEO reports also inspect a bounded sample of internal/external links and redirect hops, identify sitemap URLs without internal links, validate social-card metadata and image responses, review hreflang and pagination relationships, inspect selected response-security headers and mixed content, and flag likely duplicate text/canonical chains. The dashboard renders search and social metadata previews from the crawl. These checks are bounded and heuristic; skipped checks and limits are included in the report.

The project is designed to run locally with Docker Compose. The dashboard is available at http://localhost:3000.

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
3. Configure `PAGESPEED_API_KEY`, `SEARCH_API_URL` and `SEARCH_API_KEY` if required.
4. For optional rendered accessibility checks, configure `ACCESSIBILITY_BROWSER_WS_ENDPOINT` with a trusted remote Playwright Chromium WebSocket endpoint. Keep this backend-only; without it the standard Lighthouse/document audit remains available and the dashboard explains that browser checks were skipped.
5. Start the application:

   ```bash
   docker compose up --build -d
   ```

6. Open:
   - Dashboard: http://localhost:3000
   - API health: http://localhost:8001/api/health
   - MongoDB Compass: `mongodb://localhost:27018`

The API and worker use `mongodb://mongo:27017/website_seo_audit` inside Docker. The host-mapped MongoDB port `27018` is only for tools running on the host.

## Services

| Service | Purpose |
|---|---|
| `dashboard` | Next.js user interface and same-origin API proxy |
| `api` | Express API, audit submission, history and diagnostics |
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

## Infrastructure diagnostics

All diagnostics endpoints except `/api/health` require the internal `x-api-token`.

- `GET /api/health` — API and MongoDB liveness/dependency health.
- `GET /api/diagnostics` — combined API, server, MongoDB, queue and worker snapshot.
- `GET /api/diagnostics/api` — API metadata, endpoint catalogue and request latency samples.
- `GET /api/diagnostics/server` — runtime OS, CPU, memory, disk, uptime and Node process metrics.
- `GET /api/diagnostics/mongodb` — connection state, database statistics, collection counts/storage/indexes and permitted server status.
- `GET /api/diagnostics/queue` — MongoDB queue counts.
- `GET /api/diagnostics/application` — API status and worker heartbeat details.

Server metrics describe the API container/runtime, not the physical host. MongoDB privileged statistics depend on database permissions. Request telemetry is an in-memory rolling sample and resets when the API restarts; it does not record request bodies, authorization headers, cookies or secrets.

## Dashboard

The dashboard includes:
- AI Visibility Audit
- Infrastructure Health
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
