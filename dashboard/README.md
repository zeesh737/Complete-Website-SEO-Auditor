# Website Audit dashboard

The Next.js dashboard includes the public audit landing page and the SEO/AI visibility, PageSpeed, accessibility, history, and report views.

## Run locally

From the repository root, start the stack with `docker compose up --build`. The dashboard is available at `http://localhost:3000`; its API and MongoDB are configured by the root Compose file and `.env`.

For dashboard-only development, run `npm install` and `npm run dev` from this directory, with the API reachable at the URL configured by the Compose environment.

## Customize the landing page

- Homepage sections, interactions, and audit entry flow: `app/page.js`.
- Theme tokens, responsive layout, and motion: `app/globals.css`.
- Site metadata and Geist font setup: `app/layout.js`.
- Canonical URL for metadata and sitemap: set `NEXT_PUBLIC_SITE_URL` to the deployed origin.

Motion uses CSS and `IntersectionObserver`; reduced-motion preferences disable reveals and cursor effects. The domain form starts a real audit. Results in the preview card are illustrative UI, not live measurements.
