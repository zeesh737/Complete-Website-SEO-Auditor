export function summarizeSeoLens({ scoring, issues = [], summary = {} }) {
  return {
    lens: 'seo',
    score: scoring?.overall ?? null,
    findings: issues,
    evidence: issues.map((issue) => issue.evidence).filter(Boolean),
    blockers: [],
    categoryScores: scoring?.categories || {},
    aiVisibilityScore: summary.aiVisibilityScore ?? null,
  };
}
