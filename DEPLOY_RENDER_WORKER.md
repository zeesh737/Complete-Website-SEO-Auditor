# Free Render API and audit processing

This setup keeps the dashboard on Vercel and runs the API plus MongoDB queue consumer together on a **free Render web service**. It avoids a paid Render Background Worker.

## Free-tier behavior

- Render free web services sleep after 15 minutes without inbound requests. The first request after sleep can take about a minute to wake the service.
- While an audit is open, the dashboard polls the API for progress, which keeps the Render service receiving requests. Keep the report page open until the audit completes. If the service sleeps during an audit, MongoDB retains the job so the worker can reclaim it after the service wakes; the audit may take longer.
- This is suitable for low-volume use, but it is not an always-on worker or a production uptime guarantee.

## Render setup

The Render Blueprint path is `render-worker.yaml`; despite its filename, it now defines a free **web service** named `website-seo-ai-audit-free-api`.

1. Cancel the payment form; do not add a card. After this branch is merged, the Blueprint will use the free web-service plan.
2. In the existing Render Blueprint settings, keep **Auto Sync** paused and keep **Blueprint Path** set to `render-worker.yaml`.
3. After merging the change, run **Manual sync**. Confirm the service plan says **Free** before applying the sync.
4. Enter the same MongoDB Atlas URI currently used by the application for `MONGODB_URI`.
5. Set `INTERNAL_API_TOKEN` to a new strong random secret. If you use the PageSpeed or CrUX API keys, enter them as `PAGESPEED_API_KEY` and `CRUX_API_KEY`.
6. Wait for the Render service health check at `/api/health` to pass. Copy its `onrender.com` URL from the service page.

## Vercel setup

In the Vercel project, set these server-side environment variables for Production:

- `API_INTERNAL_URL`: the Render service URL, for example `https://website-seo-ai-audit-free-api.onrender.com`.
- `INTERNAL_API_TOKEN`: the exact same token value you set on the Render API service.

The token must match on both platforms. Redeploy the Vercel dashboard after setting the variables. The API proxy sends this token server-side; it is not exposed to browser JavaScript.

## Verify

Open the app, submit an audit, and leave its report page open while it runs. The infrastructure health page should show a worker heartbeat when the Render service is awake, and the audit should move from **Queued** to **Running**. A sleeping free service may report offline until its next request wakes it.

Do not commit database URIs, API keys, or the internal token to Git.
