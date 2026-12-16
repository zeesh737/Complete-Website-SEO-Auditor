// Shared public identity and page-specific JSON-LD. Keep claims aligned with visible content.
export function siteOrigin() {
  const fallback = "https://complete-website-seo-auditor.vercel.app";
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SITE_URL || fallback);
    return ["https:", "http:"].includes(url.protocol) ? url.origin : fallback;
  } catch { return fallback; }
}

export const homepageFaq = [
  ["Does an AI visibility score guarantee AI citations?", "No. It summarizes observable technical and content signals. It does not measure actual citations, ranking, or model training inclusion."],
  ["Are PageSpeed scores the same as real-user results?", "No. PageSpeed lab runs test a simulated visit. Chrome UX Report field data reflects eligible real visits and is shown separately when available."],
  ["Does an automated accessibility scan prove WCAG compliance?", "No. Automated scans catch common barriers, but a complete accessibility review also needs manual keyboard, screen reader, and user testing."],
  ["Can I check whether changes improved the site?", "Yes. Run another audit after making a change and compare the evidence and results. Some signals, especially performance, can vary between runs."]
];

export function publicStructuredData(page = "home") {
  const origin = siteOrigin();
  const home = origin + "/";
  const personId = origin + "/#developer";
  const websiteId = origin + "/#website";
  const appId = origin + "/#application";
  const compare = origin + "/compare";
  const graph = [
    {
      "@type": "Person", "@id": personId, name: "Zeeshan Khan",
      jobTitle: "Node.js & Scalable Backend Solutions Expert",
      url: "https://zeesh-portfolio.vercel.app/"
    },
    {
      "@type": "WebSite", "@id": websiteId, url: home, name: "Audit Studio",
      inLanguage: "en", description: "Audit Studio helps teams review website SEO, AI visibility, accessibility, performance and comparisons.",
      creator: { "@id": personId }, publisher: { "@id": personId }
    },
    {
      "@type": "SoftwareApplication", "@id": appId, name: "Audit Studio",
      url: home, description: "A website auditing workspace for SEO, AI visibility, accessibility, performance, and site comparison.",
      applicationCategory: "BusinessApplication", operatingSystem: "Web",
      creator: { "@id": personId }, publisher: { "@id": personId },
      featureList: ["AI visibility and SEO audits", "Page accessibility audits", "PageSpeed results", "Website benchmarking"]
    }
  ];
  // An organization is included only when its actual public identity is provided.
  const organizationName = process.env.NEXT_PUBLIC_ORGANIZATION_NAME?.trim();
  if (organizationName) {
    const organizationId = origin + "/#organization";
    const organization = { "@type": "Organization", "@id": organizationId, name: organizationName, url: home };
    const sameAs = (process.env.NEXT_PUBLIC_ORGANIZATION_SAME_AS || "").split(",").map(value => value.trim()).filter(value => {
      try { return new URL(value).protocol === "https:"; } catch { return false; }
    });
    if (sameAs.length) organization.sameAs = sameAs;
    graph.push(organization);
    graph.find(item => item["@id"] === websiteId).publisher = { "@id": organizationId };
    graph.find(item => item["@id"] === appId).publisher = { "@id": organizationId };
  }
  if (page === "compare") {
    graph.push({
      "@type": "WebPage", "@id": compare + "#webpage", url: compare,
      name: "Website comparison", description: "Compare two public websites across search visibility, performance, and technical audit signals.",
      isPartOf: { "@id": websiteId }, about: { "@id": appId }, inLanguage: "en",
      breadcrumb: { "@id": compare + "#breadcrumb" }
    }, {
      "@type": "BreadcrumbList", "@id": compare + "#breadcrumb",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Overview", item: home },
        { "@type": "ListItem", position: 2, name: "Website comparison", item: compare }
      ]
    });
  } else {
    graph.push({
      "@type": "FAQPage", "@id": home + "#webpage", url: home,
      name: "Website SEO, AI Visibility & Accessibility Audit",
      isPartOf: { "@id": websiteId }, about: { "@id": appId }, inLanguage: "en",
      mainEntity: homepageFaq.map(([question, answer]) => ({
        "@type": "Question", name: question,
        acceptedAnswer: { "@type": "Answer", text: answer }
      }))
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function serializeStructuredData(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function publicPageStructuredData(path, title, description) {
  const origin = siteOrigin();
  const url = origin + path;
  const website = origin + "/#website";
  const app = origin + "/#application";
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...publicStructuredData()["@graph"].filter(node => node["@type"] !== "FAQPage"),
      { "@type": "WebPage", "@id": url + "#webpage", url, name: title, description, inLanguage: "en",
        isPartOf: { "@id": website }, about: { "@id": app },
        ...(path.startsWith("/guides/") ? { breadcrumb: { "@id": url + "#breadcrumb" } } : {}) },
      ...(path.startsWith("/guides/") ? [{ "@type": "BreadcrumbList", "@id": url + "#breadcrumb", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Overview", item: origin + "/" },
        ...(path.startsWith("/guides/") ? [{ "@type": "ListItem", position: 2, name: "Guides", item: origin + "/guides" }] : []),
        { "@type": "ListItem", position: 3, name: title, item: url }
      ] }] : [])
    ]
  };
}
