import { siteOrigin } from "./siteStructuredData";

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/infra-health", "/audit-history"] }],
    sitemap: siteOrigin() + "/sitemap.xml"
  };
}
