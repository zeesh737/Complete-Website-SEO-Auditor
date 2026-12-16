import { siteOrigin } from "./siteStructuredData";

export function publicMetadata(path, title, description) {
  const url = siteOrigin() + path;
  return {
    title: title + " | Audit Studio", description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "Audit Studio", title: title + " | Audit Studio", description, url,
      images: [{ url: siteOrigin() + "/social-preview?section=" + (path === "/compare" ? "compare" : "home"), width: 1200, height: 630, alt: "Audit Studio website auditing workspace" }] },
    twitter: { card: "summary_large_image", title: title + " | Audit Studio", description,
      images: [siteOrigin() + "/social-preview?section=" + (path === "/compare" ? "compare" : "home")] }
  };
}
