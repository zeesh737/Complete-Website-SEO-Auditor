import { siteOrigin } from "./siteStructuredData";

export default function sitemap() {
  const origin = siteOrigin();
  return [
    { url: origin + "/", changeFrequency: "monthly", priority: 1 },
    { url: origin + "/compare", changeFrequency: "monthly", priority: 0.8 }
  ];
}
