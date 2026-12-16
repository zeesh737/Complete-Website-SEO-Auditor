import { siteOrigin } from "../siteStructuredData";
import { guides, guidePath } from "../publicContent";

export function GET() {
  const origin = siteOrigin();
  const text = [
    "# Audit Studio", "", "> Website auditing workspace for SEO, AI visibility, accessibility and benchmarking.", "",
    "## Workspace", "",
    `- [Overview](${origin}/): Introduction to the audit workspace.`,
    `- [AI visibility audit](${origin}/ai-visibility-audit): Review observable discovery signals.`,
    `- [Accessibility audit](${origin}/accessibility-audit): Review common accessibility barriers.`,
    `- [Compare websites](${origin}/compare): Benchmark two public websites.`, "",
    "## Guides", "",
    ...guides.map(guide => `- [${guide.title}](${origin}${guidePath(guide)}): ${guide.description}`), ""
  ].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
