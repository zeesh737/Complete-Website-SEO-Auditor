export const guides = [
  {
    slug: "ai-visibility",
    title: "Understanding AI visibility",
    description: "Learn how crawl access, structured data, and useful content support AI discovery, and how to interpret readiness scores.",
    category: "AI discovery",
    related: "/ai-visibility-audit",
    relatedLabel: "Run an AI visibility audit",
    sections: [
      ["What an AI visibility audit measures", "An AI visibility audit examines observable signals that help crawlers access and interpret a site. It can reveal blocked pages, unclear content, or inconsistent entity information. A readiness score does not establish whether an AI assistant has cited your site."],
      ["Check access first", "Review robots.txt for the user agents relevant to your goals and inspect important pages for noindex directives. Check that your sitemap lists preferred canonical URLs and that those URLs return successful responses. A crawler may have different access rules from a search indexer."],
      ["Make the meaning clear", "Use descriptive headings, concise explanations, and consistent names for your organization and products. Add structured data that describes visible content, then validate the markup. Links from relevant pages can help people and crawlers find supporting information."],
      ["Use the evidence", "Start with findings affecting important pages. Verify each URL and its evidence, make a focused change, and run the audit again. Track actual citations separately with documented prompts and dates when a provider offers suitable tools."]
    ]
  },
  {
    slug: "accessibility-audits",
    title: "A practical guide to accessibility audits",
    description: "Understand automated accessibility findings, manual checks, and how to prioritize fixes for an inclusive website.",
    category: "Accessibility",
    related: "/accessibility-audit",
    relatedLabel: "Run an accessibility audit",
    sections: [
      ["Start with a representative page", "Choose a page people use for an important task, such as finding information or completing a form. Automated checks can flag missing labels, contrast issues, and some structural problems. Results depend on the page state and the checks performed."],
      ["Review the affected elements", "Inspect each reported selector and confirm the issue in the rendered page. Give form controls meaningful labels, use semantic buttons and links, and provide text alternatives for informative images. Decorative images can have empty alternative text."],
      ["Test with a keyboard", "Navigate with Tab and Shift+Tab, activate controls with the keyboard, and check that focus is visible and follows a useful order. Test dialogs for focus management and make sure users can leave them. Review zoom and narrow-screen layouts."],
      ["Verify with people and assistive technology", "Recheck fixes with a screen reader and, where possible, involve people with disabilities in task testing. Automated results alone cannot establish WCAG conformance. Record the page, steps, expected behavior, and outcome for each issue."]
    ]
  },
  {
    slug: "competitor-benchmarking",
    title: "Website competitor benchmarking",
    description: "Compare websites using consistent SEO, AI readiness, and performance signals and turn differences into actionable priorities.",
    category: "Benchmarking",
    related: "/compare",
    relatedLabel: "Compare two websites",
    sections: [
      ["Choose comparable websites", "Select a competitor serving a similar audience or a site whose approach you want to understand. Compare similar page types when possible. A large catalog and a small service site may have different crawl coverage and goals."],
      ["Run the same checks", "Enter both public URLs in the comparison workspace. Review the audit dates, tested signals, and page coverage before interpreting differences. Missing results should remain unscored, and lab performance can vary between runs."],
      ["Investigate the gap", "Look at individual signals such as structured data coverage, crawler access, and mobile and desktop performance. Inspect the evidence behind a difference. A higher score can suggest an area to investigate without proving a ranking advantage."],
      ["Turn findings into a plan", "Prioritize changes that help your own users and address verified issues. Document the affected URL, proposed fix, and verification steps. Repeat the comparison after changes using similar conditions."]
    ]
  }
];

export const auditPages = {
  ai: {
    path: "/ai-visibility-audit",
    title: "AI visibility audit",
    description: "Review crawl access, structured data, content, and other observable AI discovery signals with Audit Studio.",
    guide: "ai-visibility"
  },
  accessibility: {
    path: "/accessibility-audit",
    title: "Website accessibility audit",
    description: "Check a public page for common accessibility barriers, inspect evidence, and plan practical fixes.",
    guide: "accessibility-audits"
  }
};

export function guidePath(guide) { return "/guides/" + guide.slug; }
