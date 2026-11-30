# Vercel deployment and API authentication

This repository uses Vercel Services for the Next.js dashboard and Express API. Keep the Vercel project root at the repository root so Vercel can read `vercel.json` and build both services.

The audit queue worker is configured as the `audit-worker` Vercel Daemon. It uses `backend/Dockerfile` and starts `node src/workers/auditWorker.js`. Daemons run only on production deployments, not previews.

## API request flow

Browser requests go to the dashboard. Its Next.js `/api/*` route adds the server-side `x-api-token` header and calls the backend through the private `BACKEND_SERVICE_URL` binding declared in `vercel.json`. Do not add a public rewrite from `/api/*` directly to Express; that bypasses the dashboard proxy and causes `401 Unauthorized` responses.

## Required Vercel environment variable

Add `INTERNAL_API_TOKEN` to the Vercel project's Production and Preview environments. Use a long random secret. The same value must be available to both the dashboard and backend services. Add the same production `MONGODB_URI` used by the backend so the worker reads the same audit queue and writes heartbeats to the same database. Do not use the `NEXT_PUBLIC_` prefix. `BACKEND_SERVICE_URL` is injected by the service binding; do not set it manually.

After changing the routing or environment variables, redeploy to **Production** to start the daemon. A Preview deployment will continue to report its worker as offline. If a request still returns 401, check that the backend deployment received the same `INTERNAL_API_TOKEN`; never paste the token into an issue or chat.

## References

- [Vercel Services](https://vercel.com/docs/services)
- [Service routing and bindings](https://vercel.com/docs/services/routing)
- [Vercel environment variables](https://vercel.com/docs/environment-variables)
