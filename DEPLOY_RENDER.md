# Deploy to Render

This project needs three Render services and a MongoDB database. The dashboard is the only public web service. Keep the API private and run the queue worker as a background worker.

## 1. Push the source to GitHub

Create a private GitHub repository and add the contents of this project. Do not upload or commit `.env`; it contains local secrets and is excluded from the source ZIP. Keep `.env.example` as the safe template.

```bash
git init
git add .
git commit -m "Initial SEO AI audit app"
git branch -M main
git remote add origin https://github.com/YOUR_ACCOUNT/YOUR_REPOSITORY.git
git push -u origin main
```

## 2. Create MongoDB

Use MongoDB Atlas or a private MongoDB service on Render. If self-hosting MongoDB on Render, attach persistent storage at `/data/db`; Render's service filesystem is otherwise ephemeral. Use a database user with a strong password and keep the connection string private.

Set `MONGODB_URI` on both the API and worker. They must use the same database. For Atlas, allow network connections from the Render services using the access method appropriate for your Atlas plan and Render outbound networking. Prefer a narrowly scoped allowlist over opening the database to all IPs.

## 3. Create the API service

- Create a **Private Service** from the GitHub repository.
- Runtime: **Docker**.
- Root Directory: `backend`.
- Dockerfile: `Dockerfile`.
- Health check path: `/api/health`.
- Set these environment variables:
  - `MONGODB_URI` — MongoDB connection string.
  - `INTERNAL_API_TOKEN` — long random secret.
  - `NODE_ENV` — `production`.
  - Optional: `MAX_CRAWL_PAGES`, `REQUEST_TIMEOUT_MS`, `CRAWL_DELAY_MS`, `PAGESPEED_API_KEY`, `SEARCH_API_URL`, `SEARCH_API_KEY`.

Render provides `PORT`; the API reads it automatically. The API's private address and port will be used by the dashboard.

## 4. Create the worker

- Create a **Background Worker** from the same repository.
- Runtime: **Docker**.
- Root Directory: `backend`.
- Dockerfile: `Dockerfile`.
- Docker Command: `node src/workers/auditWorker.js`.
- Set `MONGODB_URI` to the same value used by the API. Also set `NODE_ENV=production` and optionally `WORKER_ID`, `WORKER_POLL_INTERVAL_MS`, and `AUDIT_JOB_LEASE_MS`.

The worker must stay running. Without it, audits remain queued.

## 5. Create the dashboard

- Create a **Web Service** from the same repository.
- Runtime: **Docker**.
- Root Directory: `dashboard`.
- Dockerfile: `Dockerfile`.
- Set these environment variables:
  - `API_INTERNAL_URL` — the API's private URL including port, for example `http://api-name:10000` using the private hostname and port shown by Render.
  - `INTERNAL_API_TOKEN` — exactly the same secret configured on the API.

The dashboard uses Render's `PORT` and proxies browser requests to the private API. The internal token stays on the server.

## 6. Verify deployment

Open the dashboard's `onrender.com` URL, run an audit, and confirm it moves from queued to completed. Check the API `/api/health` endpoint from the Render service logs or dashboard. Confirm the worker logs show it started and claimed the audit.

## Before inviting users

This project does not yet include user accounts, authentication, per-user site ownership, or usage quotas. The dashboard is public when deployed as a web service, so add authentication and rate limiting before sharing it broadly. Keep MongoDB private, store secrets only in Render environment settings, and configure regular MongoDB backups.

## References

- [Render Blueprint specification](https://render.com/docs/blueprint-spec)
- [Render Docker services](https://render.com/docs/docker)
- [Render persistent disks](https://render.com/docs/disks)
- [Deploy MongoDB on Render](https://render.com/docs/deploy-mongodb)
