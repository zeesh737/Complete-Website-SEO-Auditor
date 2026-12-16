import { siteOrigin } from "./siteStructuredData";
import { auditPages, guides, guidePath } from "./publicContent";

export default function sitemap() {
  const origin = siteOrigin();
  return ["/", "/compare", "/guides", ...Object.values(auditPages).map(page => page.path), ...guides.map(guidePath)]
    .map(path => ({ url: origin + path, changeFrequency: "monthly", priority: path === "/" ? 1 : 0.8 }));
}
