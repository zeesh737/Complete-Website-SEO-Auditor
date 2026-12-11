const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://complete-website-seo-auditor.vercel.app").replace(/\/$/, "");

export default function sitemap() {
  return [{
    url: siteUrl,
    changeFrequency: "monthly",
    priority: 1,
  }];
}
