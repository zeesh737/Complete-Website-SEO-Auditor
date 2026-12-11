const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://complete-website-seo-auditor.vercel.app").replace(/\/$/, "");

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/infra-health"] }],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
