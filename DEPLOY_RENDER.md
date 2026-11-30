# Deploy on Render

The root `render.yaml` defines the dashboard and API as free web services. The API starts the MongoDB-backed queue consumer in the same process, so a separate paid Background Worker is not required.

## Cost and availability

- The Blueprint creates only free web services, so it does not require a paid Background Worker.
- Render's free web services spin down after inactivity. The embedded queue consumer runs while the API service is awake; when the service restarts, queued and expired jobs can be reclaimed from MongoDB. The first request after a quiet period may be slow, and an audit may pause if the API sleeps during a long idle period.
- For an always-on queue consumer, Render requires a paid Background Worker. The smallest listed plan starts at **$7/month**; this Blueprint deliberately avoids it.

## Create the Render Blueprint

1. In Render, create a Blueprint from `zeesh737/Complete-Website-SEO-Auditor` and select the repository's `main` branch.
2. Render reads `render.yaml` and creates the two free web services.
3. When Render prompts for `MONGODB_URI`, provide the MongoDB Atlas connection string used by the current deployment. It is intentionally not stored in Git.
4. Render generates `INTERNAL_API_TOKEN` and shares it with the dashboard.
5. Wait for the API health check to pass and open the dashboard's `onrender.com` URL. The worker heartbeat should report online whenever the API service is awake.

If the API cannot connect to MongoDB, check the Atlas Network Access allowlist for Render's outbound addresses. Do not put database credentials in `render.yaml` or commit a `.env` file.
