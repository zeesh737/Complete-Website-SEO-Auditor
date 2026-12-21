export const LENS_IDS = ['seo', 'accessibility'];
export const ACCESSIBILITY_PROFILES = [
  'screen_reader',
  'keyboard_only',
  'hard_of_hearing',
  'large_text',
  'motion_sensitive',
];
export const ACCESSIBILITY_TASKS = ['browse', 'sign_up', 'log_in', 'buy', 'contact'];

const severityMap = { critical: 'blocker', high: 'major', medium: 'minor', low: 'info' };

export function normalizeAccessibilityFinding(item, pageUrl) {
  const firstNode = item.nodes?.[0] || {};
  return {
    id: `${item.id || 'accessibility-check'}:${pageUrl}`,
    ruleId: item.id || 'accessibility-check',
    severity: severityMap[item.severity] || item.severity || 'minor',
    pageUrl,
    elementSelector: firstNode.selector || null,
    wcagCriterion: item.wcagCriterion || null,
    message: item.description || item.title || 'Review this accessibility finding.',
    title: item.title || item.id || 'Accessibility finding',
    evidence: {
      snippet: firstNode.html || null,
      explanation: firstNode.explanation || null,
      screenshotRef: item.visualReference || null,
      wcag: item.wcag || null,
    },
    fixSuggestion: item.codeSuggestion || null,
    profiles: profilesForRule(item.id),
    blockerTasks: [],
  };
}

export function profilesForRule(ruleId = '') {
  const id = String(ruleId).toLowerCase();
  if (/image-alt|button-name|link-name|label|heading|landmark|aria|document-title|html-has-lang/.test(id)) return ['screen_reader'];
  if (/keyboard|focus|trap|target|hover|drag/.test(id)) return ['keyboard_only'];
  if (/caption|transcript|audio|video|sound/.test(id)) return ['hard_of_hearing'];
  if (/reflow|zoom|text-size|viewport/.test(id)) return ['large_text'];
  if (/motion|flash|autoplay|animation/.test(id)) return ['motion_sensitive'];
  return ACCESSIBILITY_PROFILES;
}

export function profileVerdicts(findings, profiles, task) {
  return profiles.map((profile) => {
    const relevant = findings.filter((finding) => finding.profiles.includes(profile));
    const blockers = relevant.filter((finding) => finding.severity === 'blocker' && finding.blockerTasks.includes(task));
    const penalty = relevant.reduce((sum, finding) => sum + ({ blocker: 60, major: 24, minor: 9, info: 2 }[finding.severity] || 0), 0);
    const easeScore = Math.max(0, Math.min(100, 100 - penalty));
    const verdict = blockers.length ? 'Likely blocked' : easeScore >= 80 ? 'Likely works' : 'May be difficult';
    const workarounds = [...new Set(relevant.map((finding) => finding.workaround).filter(Boolean))];
    return {
      profile,
      task,
      verdict,
      easeScore,
      blockers: blockers.map((finding) => finding.id),
      findingIds: relevant.map((finding) => finding.id),
      explanation: verdict === 'Likely blocked'
        ? 'A key part of this task may be unavailable with this access need. Try the workaround below or contact the site for another way to complete it.'
        : verdict === 'May be difficult'
          ? 'Some parts of this task may take extra effort. Review the examples below and try the workarounds if needed.'
          : 'No major problems were found in the checks related to this access need. Some parts still need a person to review.' ,
      workarounds,
    };
  });
}
