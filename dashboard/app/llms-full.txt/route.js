import { siteOrigin } from "../siteStructuredData";
import { guides, guidePath } from "../publicContent";

export function GET() {
  const origin = siteOrigin();
  const text = [
    "# Audit Studio", "", "> Public guide to the website audit workspace.", "",
    `Overview: ${origin}/`,
    `AI visibility audit: ${origin}/ai-visibility-audit`,
    `Accessibility audit: ${origin}/accessibility-audit`,
    `Website comparison: ${origin}/compare`, "",
    ...guides.flatMap(guide => [
      `## ${guide.title}`, `URL: ${origin}${guidePath(guide)}`, "", guide.description, "",
      ...guide.sections.flatMap(([heading, body]) => [`### ${heading}`, "", body, ""])
    ])
  ].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
