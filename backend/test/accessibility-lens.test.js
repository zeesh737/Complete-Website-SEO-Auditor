import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { analyzeAccessibilityLens } from '../src/lib/lenses/accessibility/index.js';
import { profileVerdicts } from '../src/lib/lenses/contracts.js';
import { repeatedFocusIndicatesTrap } from '../src/services/headlessAccessibility.js';

const fixture = (name) => readFile(fileURLToPath(new URL(`./fixtures/accessibility/${name}`, import.meta.url)), 'utf8');

test('missing-label fixture produces form-label findings and owner fixes', async () => {
  const html = await fixture('missing-labels.html');
  const result = await analyzeAccessibilityLens({ pages: [{ url: 'https://example.test/login', sourceHtml: html }], includeRendered: false });
  const label = result.findings.find((item) => item.ruleId === 'label');
  assert.ok(label);
  assert.match(label.message, /label/i);
  assert.match(label.fixSuggestion.code, /<label/);
  assert.equal(label.severity, 'major');
});

test('video without captions fixture produces a hearing-related finding', async () => {
  const html = await fixture('no-captions.html');
  const result = await analyzeAccessibilityLens({ pages: [{ url: 'https://example.test/video', sourceHtml: html }], profiles: ['hard_of_hearing'], includeRendered: false });
  const captions = result.findings.find((item) => item.ruleId === 'video-captions');
  assert.ok(captions);
  assert.match(captions.fixSuggestion.code, /track kind="captions"/);
  assert.deepEqual(result.verdicts.map((item) => item.profile), ['hard_of_hearing']);
});

test('keyboard-trap fixture is not claimed as tested without a rendered browser', async () => {
  const html = await fixture('keyboard-trap.html');
  assert.match(html, /preventDefault\(\)/);
  const result = await analyzeAccessibilityLens({ pages: [{ url: 'https://example.test/checkout', sourceHtml: html }], includeRendered: false });
  assert.ok(result.notTested.some((item) => /keyboard navigation/i.test(item)));
  assert.equal(result.findings.some((item) => item.ruleId.includes('keyboard-trap')), false);
  assert.equal(repeatedFocusIndicatesTrap(new Map([[0, 1], [1, 3]]), 2), true);
  assert.equal(repeatedFocusIndicatesTrap(new Map([[0, 3]]), 1), false);
});

test('a task is called blocked only when a matching blocker was found', () => {
  const finding = { id: 'x', severity: 'major', profiles: ['keyboard_only'], blockerTasks: ['buy'], workaround: null };
  assert.equal(profileVerdicts([finding], ['keyboard_only'], 'buy')[0].verdict, 'May be difficult');
  finding.severity = 'blocker';
  assert.equal(profileVerdicts([finding], ['keyboard_only'], 'buy')[0].verdict, 'Likely blocked');
  assert.equal(profileVerdicts([finding], ['screen_reader'], 'buy')[0].verdict, 'Likely works');
});
