export const wcagCriteria = {
  '1.1.1': { name: 'Non-text Content', principle: 'Perceivable', level: 'A', versions: ['2.1', '2.2'] },
  '1.3.1': { name: 'Info and Relationships', principle: 'Perceivable', level: 'A', versions: ['2.1', '2.2'] },
  '1.3.5': { name: 'Identify Input Purpose', principle: 'Perceivable', level: 'AA', versions: ['2.1', '2.2'] },
  '1.4.3': { name: 'Contrast (Minimum)', principle: 'Perceivable', level: 'AA', versions: ['2.1', '2.2'] },
  '1.4.4': { name: 'Resize Text', principle: 'Perceivable', level: 'AA', versions: ['2.1', '2.2'] },
  '1.4.6': { name: 'Contrast (Enhanced)', principle: 'Perceivable', level: 'AAA', versions: ['2.1', '2.2'] },
  '1.4.12': { name: 'Text Spacing', principle: 'Perceivable', level: 'AA', versions: ['2.1', '2.2'] },
  '1.4.10': { name: 'Reflow', principle: 'Perceivable', level: 'AA', versions: ['2.1', '2.2'] },
  '1.4.11': { name: 'Non-text Contrast', principle: 'Perceivable', level: 'AA', versions: ['2.1', '2.2'] },
  '2.1.1': { name: 'Keyboard', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.1.2': { name: 'No Keyboard Trap', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.2.2': { name: 'Pause, Stop, Hide', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.4.1': { name: 'Bypass Blocks', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.4.2': { name: 'Page Titled', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.4.3': { name: 'Focus Order', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.4.4': { name: 'Link Purpose (In Context)', principle: 'Operable', level: 'A', versions: ['2.1', '2.2'] },
  '2.4.6': { name: 'Headings and Labels', principle: 'Operable', level: 'AA', versions: ['2.1', '2.2'] },
  '2.4.7': { name: 'Focus Visible', principle: 'Operable', level: 'AA', versions: ['2.1', '2.2'] },
  '2.4.11': { name: 'Focus Not Obscured (Minimum)', principle: 'Operable', level: 'AA', versions: ['2.2'] },
  '2.5.8': { name: 'Target Size (Minimum)', principle: 'Operable', level: 'AA', versions: ['2.2'] },
  '3.1.1': { name: 'Language of Page', principle: 'Understandable', level: 'A', versions: ['2.1', '2.2'] },
  '3.3.2': { name: 'Labels or Instructions', principle: 'Understandable', level: 'A', versions: ['2.1', '2.2'] },
  '3.3.3': { name: 'Error Suggestion', principle: 'Understandable', level: 'AA', versions: ['2.1', '2.2'] },
  '4.1.1': { name: 'Parsing', principle: 'Robust', level: 'A', versions: ['2.1'], note: 'Removed from WCAG 2.2; retained here for WCAG 2.1 and legacy audit mapping.' },
  '4.1.2': { name: 'Name, Role, Value', principle: 'Robust', level: 'A', versions: ['2.1', '2.2'] },
  '4.1.3': { name: 'Status Messages', principle: 'Robust', level: 'AA', versions: ['2.1', '2.2'] },
};

export function wcagCriterionByCode(id) {
  return wcagCriteria[id] ? { id, ...wcagCriteria[id] } : null;
}
