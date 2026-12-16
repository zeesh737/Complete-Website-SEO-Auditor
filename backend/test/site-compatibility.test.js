import test from "node:test";
import assert from "node:assert/strict";
import { extract } from "../src/services/crawler.js";
import { schemas, contentEntity, issuesFor } from "../src/services/analysis.js";
import { evaluateAIVisibility } from "../src/services/aiVisibility.js";

test("decorative empty alt is valid while missing alt is reported", () => {
  const page = extract("https://example.com/", { status: 200, headers: {}, data: '<main><img src="/logo.svg" alt=""><img src="/photo.jpg"></main>' });
  assert.equal(page.images[0].hasAlt, true);
  assert.equal(page.images[1].hasAlt, false);
  assert.equal(page.elementEvidence.filter(item => item.type === "Image without alt attribute").length, 1);
  assert.ok(issuesFor([page]).some(issue => issue.title === "Images missing alt attributes"));
  page.images.pop();
  assert.ok(!issuesFor([page]).some(issue => issue.title === "Images missing alt attributes"));
});

test("linked individual publisher and declared brand are recognized", () => {
  const page = extract("https://example.com/", { status: 200, headers: {}, data: `
    <title>Audit Studio | Website audit</title><main><h1>Audit Studio</h1></main>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
      {"@type":"Person","@id":"https://example.com/#person","name":"Developer"},
      {"@type":"WebSite","@id":"https://example.com/#website","name":"Audit Studio","url":"https://example.com/","publisher":{"@id":"https://example.com/#person"}}
    ]}</script>` });
  const summary = schemas([page]);
  assert.equal(summary.publisherIdentity.found, true);
  assert.equal(summary.types.Organization.found, false);
  const entity = contentEntity([page], "example.com", summary);
  assert.equal(entity.brandToken, "audit studio");
  assert.equal(entity.titlesContainingBrand, 1);
  const result = evaluateAIVisibility({ pages: [page], robots: {}, bots: [], resources: [], schemaSummary: summary, entity, mentions: {} });
  assert.ok(result.checks.find(check => check.name === "Publisher identity structured data").passed);
  assert.ok(!result.recommendations.some(issue => issue.title === "Add publisher identity structured data"));
});
