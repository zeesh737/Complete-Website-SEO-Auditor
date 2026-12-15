import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichIssues } from '../src/services/issueGuidance.js';

test('guidance preserves issue data and links captured evidence', () => {
  const [issue] = enrichIssues([{title:'Missing canonical link', affectedUrls:['https://example.test/'], evidence:{count:1}}], [
    {url:'https://example.test/',elementEvidence:[{type:'Document metadata',html:'<title>Test</title>'}]}
  ]);
  assert.equal(issue.evidence.count, 1);
  assert.equal(issue.evidence.elementExamples.length, 1);
  assert.equal(issue.effort, 'Low');
  assert.ok(issue.codeExample);
});
