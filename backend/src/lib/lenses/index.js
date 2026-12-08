import { LENS_IDS } from './contracts.js';
import { analyzeAccessibilityLens } from './accessibility/index.js';
import { summarizeSeoLens } from './seo/index.js';

export async function runLenses(names, context) {
  const selected = [...new Set(names?.length ? names : ['seo'])];
  const unknown = selected.filter((name) => !LENS_IDS.includes(name));
  if (unknown.length) throw new Error(`Unsupported audit lens: ${unknown.join(', ')}`);
  const results = {};
  for (const name of selected) {
    if (name === 'seo') results.seo = summarizeSeoLens(context);
    if (name === 'accessibility') results.accessibility = await analyzeAccessibilityLens(context.accessibility || {});
  }
  return results;
}
