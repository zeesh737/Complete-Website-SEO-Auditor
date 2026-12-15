// Guidance for checks the crawler can verify directly from HTML.
const guidance = {
  'Missing page titles': {
    effort: 'Low', steps: ['Add a descriptive, unique title to each affected page template.', 'Check the rendered HTML for one title element.'],
    example: '<title>Page topic | Brand</title>', types: ['Document metadata'],
    verification: 'Re-crawl the affected URLs and confirm each has a descriptive title.'
  },
  'Missing meta descriptions': {
    effort: 'Low', steps: ['Write a useful page-specific description.', 'Render it in the document head.'],
    example: '<meta name="description" content="A concise description of this page.">',
    types: ['Document metadata'], verification: 'Re-crawl and inspect the description on each affected URL.'
  },
  'Missing H1 heading': {
    effort: 'Low', steps: ['Identify the main topic of the page.', 'Add a visible heading describing that topic.'],
    example: '<h1>Page topic</h1>', types: ['Primary heading'],
    verification: 'Re-crawl and confirm a meaningful H1 is present.'
  },
  'Missing canonical link': {
    effort: 'Low', steps: ['Choose the preferred URL for each page.', 'Add a canonical link in the document head.'],
    example: '<link rel="canonical" href="https://example.com/preferred-page">', types: ['Document metadata'],
    verification: 'Inspect the canonical URL in the HTML and confirm it points to the intended page.'
  },
  'Images missing alt attributes': {
    effort: 'Medium', steps: ['Review each image in context.', 'Describe informative images and use empty alt text for decorative images.'],
    example: '<img src="/chart.png" alt="Revenue increased from January to March">', types: ['Image without descriptive alt'],
    verification: 'Review image alternatives manually and re-run the accessibility checks.'
  },
  'Noindex directive detected': {
    effort: 'Low', steps: ['Confirm whether the page should be indexed.', 'Remove noindex only from pages intended for indexing.'],
    types: ['Document metadata'], verification: 'Inspect the HTML robots directive and confirm the intended indexing policy.'
  }
};

export function enrichIssues(issues, pages) {
  const byUrl = new Map(pages.map(p => [p.url, p]));
  return issues.map(issue => {
    const g = guidance[issue.title];
    const examples = (issue.affectedUrls || []).slice(0, 5).map(url => ({
      url, elements: (byUrl.get(url)?.elementEvidence || []).filter(e => g?.types?.includes(e.type)).slice(0, 3)
    })).filter(e => e.elements.length);
    return {
      ...issue,
      evidence: { ...(issue.evidence || {}), ...(examples.length ? { elementExamples: examples } : {}) },
      effort: issue.effort || g?.effort || 'Not estimated',
      implementationSteps: issue.implementationSteps?.length ? issue.implementationSteps : g?.steps || [issue.recommendation].filter(Boolean),
      verification: issue.verification || g?.verification || 'Re-run the audit and compare the finding and its evidence.',
      codeExample: issue.codeExample || g?.example
    };
  });
}
