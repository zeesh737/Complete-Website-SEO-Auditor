# Deploy the audit worker on Render

This Blueprint deploys only the MongoDB-backed audit worker. Keep the dashboard, API, and MongoDB where they are. The worker runs the existing `npm run worker` command and consumes jobs from the same MongoDB `AuditJob` collection as the API.

## Deploy

1. Push this repository branch to GitHub.
2. In Render, choose **New → Blueprint** and connect this repository.
3. Set **Blueprint Path** to `render-worker.yaml`.
4. Review the worker service and its compute plan, then deploy it.
5. Enter the same `MONGODB_URI` used by the live API. For any enabled integrations, enter the matching `PAGESPEED_API_KEY`, `CRUX_API_KEY`, `SEARCH_API_URL`, `SEARCH_API_KEY`, `ACCESSIBILITY_BROWSER_WS_ENDPOINT`, or `ANTHROPIC_API_KEY` values. Do not paste secrets into Git or chat.
6. Allow the Render worker to connect to MongoDB through the database provider's network controls. Avoid opening database access to all IPs unless you have deliberately accepted that exposure.
7. Confirm Render logs show `MongoDB-backed audit worker ready`, then submit a test audit and confirm it completes.

## Vercel

The Vercel Daemon declaration has been removed from `vercel.json`, so Vercel no longer tries to run the worker under the exhausted Hobby Daemons quota. Keep `ENABLE_EMBEDDED_WORKER` unset or set to `false` on the live API so Render is the only queue consumer.

Render Background Workers run continuously on a paid compute plan. Review the selected plan and recurring cost before deployment.
