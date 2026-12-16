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

## Public structured data

The homepage includes linked WebSite, SoftwareApplication, Person and FAQPage JSON-LD. The comparison page includes WebPage and BreadcrumbList data. Private audit history and infrastructure pages are excluded from the sitemap and marked noindex.

Set `NEXT_PUBLIC_SITE_URL` to the canonical production origin before building. If Audit Studio is published by a separate organization, optionally set `NEXT_PUBLIC_ORGANIZATION_NAME` and `NEXT_PUBLIC_ORGANIZATION_SAME_AS` (comma-separated official HTTPS profiles). These values are public and embedded at build time. Leave them unset for an individual publisher. No ratings, prices, or business addresses are inferred.

## Public routes and sharing

The AI visibility and accessibility workspaces live at `/ai-visibility-audit` and `/accessibility-audit`. Legacy `/?view=audit` and `/?view=accessibility` links redirect to their canonical routes. The resource library is at `/guides` and its content is maintained in `app/publicContent.js`.

Social cards are generated at `/social-preview?section=home` and `/social-preview?section=compare`. Set `NEXT_PUBLIC_SITE_URL` to the public HTTPS origin at build time for correct canonical, sitemap and social image URLs.

For real-user performance, check the Core Web Vitals report in Google Search Console or an eligible Chrome UX Report property. Local browser paint measurements are lab observations and do not establish field performance.
