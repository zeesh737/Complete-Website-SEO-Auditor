# Fix Vercel API proxy errors

The Vercel deployment hosts the Next.js dashboard only. Its `/api/*` routes proxy requests to a separately hosted Express API. A Vercel function cannot use the API running on your laptop or Docker Compose's `localhost:8000`.

## Vercel project settings

Set the Vercel project's **Root Directory** to `dashboard` and use the detected Next.js build settings.

Add these environment variables in **Settings → Environment Variables**:

| Key | Value |
|---|---|
| `API_INTERNAL_URL` | The public base URL for the deployed API, e.g. `https://your-api.onrender.com` (no `/api` suffix) |
| `INTERNAL_API_TOKEN` | The exact same long random token configured on the API service |

Add them to Production and Preview as needed. After saving or changing environment variables, create a new Vercel deployment; existing deployments do not pick up changed values.

## Host the API and worker

Deploy the Express API as a public Render **Web Service** and the queue consumer as a Render **Background Worker**. The Vercel function must reach the API over a public HTTPS URL, so a Render Private Service URL will not work from Vercel. The API requires `MONGODB_URI` and the same `INTERNAL_API_TOKEN` used by Vercel. The worker requires the same `MONGODB_URI` and must keep running to process queued audits.

Use MongoDB Atlas or a private MongoDB service with persistent storage. Do not point production services at local Docker or `localhost` addresses.

## Confirm the fix

After redeploying, visit the Vercel site and refresh Infrastructure Health. If configuration is missing, the proxy now returns a direct JSON message naming the missing environment variable. If the API cannot be reached, it returns a 502 JSON error rather than an opaque HTML 500 page.

Keep `INTERNAL_API_TOKEN` server-side; do not prefix it with `NEXT_PUBLIC_`. This application does not yet include dashboard user authentication or rate limiting, so add those before making it broadly available.

## References

- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Vercel Next.js deployment](https://vercel.com/docs/frameworks/full-stack/nextjs)
- [Render web services](https://render.com/docs/web-services)
- [Render background workers](https://render.com/docs/background-workers)
