import test from 'node:test';
import assert from 'node:assert/strict';
import { basicDocumentChecks, normalizeLighthouseAccessibility } from '../src/services/accessibility.js';

test('reports common document accessibility failures with element evidence and suggestions', () => {
  const html = `<!doctype html>
    <html><head><title></title></head><body>
      <img src="portrait.jpg">
      <button></button>
      <a href="/account"></a>
      <input id="email" type="email">
      <div id="duplicate"></div><div id="duplicate"></div>
      <h1>Account</h1><h3>Profile</h3>
    </body></html>`;
  const result = basicDocumentChecks(html, 'https://example.org/account');
  const issueIds = result.findings.map((finding) => finding.id);

  assert.equal(result.status, 'static_only');
  assert.equal(result.score, null);
  assert.equal(result.testedChecks, 9);
  assert.equal(result.failedChecks, 9);
  for (const id of ['html-has-lang', 'document-title', 'image-alt', 'button-name', 'link-name', 'label', 'duplicate-id-aria', 'heading-order', 'landmark-one-main']) {
    assert.ok(issueIds.includes(id), `expected ${id} finding`);
  }
  const image = result.findings.find((finding) => finding.id === 'image-alt');
  assert.match(image.nodes[0].selector, /img/);
  assert.match(image.codeSuggestion.code, /alt=/);
  assert.ok(image.codeSuggestion.note);
});

test('passes basic document checks for labeled, named, well-structured markup', () => {
  const html = `<!doctype html>
    <html lang="en"><head><title>Account settings</title></head><body>
      <main><h1>Account</h1><h2>Profile</h2>
        <img src="portrait.jpg" alt="Portrait of Alex">
        <button type="button">Save profile</button>
        <a href="/help">Get help</a>
        <label for="email">Email</label><input id="email" type="email">
      </main>
    </body></html>`;
  const result = basicDocumentChecks(html, 'https://example.org/account');

  assert.equal(result.findings.length, 0);
  assert.equal(result.passedChecks, 9);
  assert.ok(result.checks.every((check) => check.status === 'passed'));
});

test('accepts an empty alt attribute for decorative images', () => {
  const html = '<html lang="en"><head><title>Home</title></head><body><main><h1>Home</h1><img src="shape.svg" alt=""></main></body></html>';
  const result = basicDocumentChecks(html, 'https://example.org/');

  assert.equal(result.findings.some((finding) => finding.id === 'image-alt'), false);
});

test('normalizes Lighthouse accessibility checks into evidence and repair suggestions', () => {
  const result = normalizeLighthouseAccessibility({
    analysisUTCTimestamp: '2026-11-30T13:00:00Z',
    lighthouseResult: {
      lighthouseVersion: '13.1.0',
      finalDisplayedUrl: 'https://example.org/page',
      categories: { accessibility: { score: 0.82, auditRefs: [
        { id: 'image-alt', weight: 5 },
        { id: 'color-contrast', weight: 3 },
        { id: 'button-name', weight: 0 },
        { id: 'link-name', weight: 0 },
      ] } },
      audits: {
        'image-alt': { title: 'Image elements have [alt] attributes', score: 0.5, description: 'Add alt text.', details: { items: [{ node: { target: ['main', 'img.hero'], snippet: '<img class="hero" src="hero.jpg">', failureSummary: 'Fix the image alternative.' } }] } },
        'color-contrast': { title: 'Background and foreground colors have sufficient contrast', score: 0.7, description: 'Increase contrast.' },
        'button-name': { title: 'Buttons have an accessible name', score: 1, description: 'Pass.' },
        'link-name': { title: 'Links have a discernible name', score: null, scoreDisplayMode: 'notApplicable' },
      },
    },
  }, 'https://example.org/page', 'desktop');

  assert.equal(result.status, 'tested');
  assert.equal(result.score, 82);
  assert.equal(result.strategy, 'desktop');
  assert.equal(result.testedChecks, 3);
  assert.equal(result.failedChecks, 2);
  assert.equal(result.checks.find((check) => check.id === 'link-name').status, 'not_applicable');
  const image = result.findings.find((finding) => finding.id === 'image-alt');
  assert.equal(image.wcag, '1.1.1 Non-text Content');
  assert.equal(image.nodes[0].selector, 'main img.hero');
  assert.match(image.nodes[0].explanation, /Fix the image alternative/);
  assert.match(image.codeSuggestion.code, /alt=/);
  assert.match(result.findings.find((finding) => finding.id === 'color-contrast').codeSuggestion.code, /4\.5:1/);
});
