import axios from 'axios';
import * as cheerio from 'cheerio';
import { cfg } from '../config.js';
import { getFollowingRedirects } from './http.js';
import { wcagCriteria } from './wcag.js';
import { runHeadlessAccessibility } from './headlessAccessibility.js';
import { analyzeAccessibilityLens } from '../lib/lenses/accessibility/index.js';

const wcagByAudit = {
  'color-contrast': '1.4.3 Contrast (Minimum)',
  'image-alt': '1.1.1 Non-text Content',
  'button-name': '4.1.2 Name, Role, Value',
  'link-name': '2.4.4 Link Purpose (In Context)',
  label: '3.3.2 Labels or Instructions',
  'html-has-lang': '3.1.1 Language of Page',
  'document-title': '2.4.2 Page Titled',
  'heading-order': '1.3.1 Info and Relationships',
  'landmark-one-main': '1.3.1 Info and Relationships',
  'aria-allowed-attr': '4.1.2 Name, Role, Value',
  'aria-valid-attr-value': '4.1.2 Name, Role, Value',
  'aria-required-attr': '4.1.2 Name, Role, Value',
  'aria-roles': '4.1.2 Name, Role, Value',
  'aria-hidden-focus': '2.4.3 Focus Order',
  'meta-viewport': '1.4.4 Resize Text',
  'duplicate-id-aria': '4.1.1 Parsing',
};

function wcagCriterionFor(auditId) {
  const id = wcagByAudit[auditId]?.match(/^(\d+\.\d+\.\d+)/)?.[1];
  return id && wcagCriteria[id] ? { id, ...wcagCriteria[id] } : null;
}
function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const value = hex.replace('#', '');
    if (!/^[\da-f]{6}$/i.test(value)) return null;
    const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const fg = luminance(foreground), bg = luminance(background);
  if (fg == null || bg == null) return null;
  const [lighter, darker] = fg > bg ? [fg, bg] : [bg, fg];
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

const contrastAlternatives = [
  { foreground: '#173B72', background: '#FFFFFF' },
  { foreground: '#344054', background: '#FFFFFF' },
  { foreground: '#FFFFFF', background: '#173B72' },
].map((pair) => ({ ...pair, ratio: contrastRatio(pair.foreground, pair.background), minimumRatio: 4.5, snippet: `color: ${pair.foreground}; background-color: ${pair.background};` }));

const suggestions = {
  'image-alt': {
    language: 'html',
    code: '<img src="team-photo.jpg" alt="The support team at the storefront">\n<!-- For decorative images: alt="" -->',
    note: 'Describe the image purposefully. Use alt="" only when the image is decorative and adds no information.',
  },
  'button-name': {
    language: 'html',
    code: '<button type="button" aria-label="Close dialog">\n  <svg aria-hidden="true" focusable="false">…</svg>\n</button>',
    note: 'Give every button a concise accessible name through visible text or aria-label.',
  },
  'link-name': {
    language: 'html',
    code: '<a href="/pricing">View pricing plans</a>',
    note: 'Use link text that describes the destination. Avoid bare “click here” links.',
  },
  label: {
    language: 'html',
    code: '<label for="email">Email address</label>\n<input id="email" name="email" type="email" autocomplete="email">',
    note: 'Associate a visible label with each form field. A placeholder alone is not a label.',
  },
  'html-has-lang': {
    language: 'html',
    code: '<html lang="en">',
    note: 'Set the document language to the primary language of the page; mark language changes on individual passages.',
  },
  'document-title': {
    language: 'html',
    code: '<title>Account settings | Example</title>',
    note: 'Provide a unique, concise title that describes this page.',
  },
  'color-contrast': {
    language: 'css',
    code: '/* For normal text, meet at least 4.5:1 contrast. */\n.text { color: #1f2937; background-color: #ffffff; }',
    note: 'Choose foreground and background colors that meet WCAG contrast for the text size. Verify the actual rendered colors, including hover and disabled states.',
  },
  'heading-order': {
    language: 'html',
    code: '<h1>Page title</h1>\n<h2>Section</h2>\n<h3>Subsection</h3>',
    note: 'Nest headings by content hierarchy. Do not choose a heading level only for its visual size.',
  },
  'landmark-one-main': {
    language: 'html',
    code: '<main id="main-content">\n  <!-- primary page content -->\n</main>',
    note: 'Place the main page content inside one main landmark; keep repeated navigation and page chrome outside it.',
  },
  'aria-allowed-attr': {
    language: 'html',
    code: '<button aria-expanded="false" aria-controls="menu">Menu</button>',
    note: 'Remove ARIA attributes that are not supported by the element’s role. Prefer native HTML controls when possible.',
  },
  'aria-valid-attr-value': {
    language: 'html',
    code: '<button aria-expanded="true">Hide details</button>',
    note: 'Use an allowed value for the ARIA attribute and keep its value synchronized with the component state.',
  },
  'aria-required-attr': {
    language: 'html',
    code: '<div role="checkbox" aria-checked="false" tabindex="0">Subscribe</div>',
    note: 'Supply the required ARIA properties for the selected role. Prefer a native element, such as <input type="checkbox">, where possible.',
  },
  'aria-roles': {
    language: 'html',
    code: '<div role="button" tabindex="0">Open menu</div>',
    note: 'Use a valid ARIA role that matches the element’s behavior. Native buttons are preferable because they include keyboard behavior.',
  },
  'aria-hidden-focus': {
    language: 'html',
    code: '<div hidden>\n  <!-- hidden content must not contain reachable controls -->\n</div>',
    note: 'Do not leave focusable elements inside an aria-hidden subtree. Hide the region with the component state and remove hidden controls from tab order.',
  },
  'meta-viewport': {
    language: 'html',
    code: '<meta name="viewport" content="width=device-width, initial-scale=1">',
    note: 'Allow users to zoom. Remove user-scalable=no and restrictive maximum-scale values.',
  },
};

function severityFor(id, weight = 0) {
  if (['color-contrast', 'image-alt', 'button-name', 'link-name', 'label', 'aria-hidden-focus'].includes(id)) return 'high';
  if (weight >= 5) return 'high';
  if (weight >= 1.5) return 'medium';
  return 'low';
}

function suggestionFor(id, title, description) {
  if (suggestions[id]) return suggestions[id];
  return {
    language: 'html',
    code: '<!-- Update the affected element according to the finding. -->',
    note: `Review “${title}” and apply the specific guidance: ${description || 'make the element programmatically understandable and operable.'}`,
  };
}

function lighthouseFinding(id, audit, weight) {
  const refs = audit.details?.items || [];
  const nodes = refs.slice(0, 12).map((item) => ({
    selector: Array.isArray(item.node?.target) ? item.node.target.join(' ') : item.node?.target || null,
    html: item.node?.snippet || item.node?.nodeLabel || null,
    explanation: item.node?.failureSummary || item.node?.explanation || null,
  }));
  const description = audit.description || audit.explanation || 'The automated accessibility check found an issue.';
  return {
    id,
    title: audit.title || id,
    severity: severityFor(id, weight),
    wcag: wcagByAudit[id] || null,
    wcagCriterion: wcagCriterionFor(id),
    description,
    helpUrl: audit.description?.match(/\]\((https?:\/\/[^)]+)\)/)?.[1] || null,
    displayValue: audit.displayValue || null,
    nodeCount: refs.length,
    nodes,
    ...(id === 'color-contrast' ? { contrastAlternatives } : {}),
    codeSuggestion: suggestionFor(id, audit.title || id, description),
  };
}

export function basicDocumentChecks(html, url) {
  const $ = cheerio.load(html || '');
  const findings = [];
  const ids = new Set($('[id]').map((_, el) => $(el).attr('id')).get());
  const checkTitles = {
    'html-has-lang': 'Page language',
    'document-title': 'Document title',
    'image-alt': 'Image alternatives',
    'button-name': 'Button names',
    'link-name': 'Link names',
    label: 'Form control labels',
    'duplicate-id-aria': 'Unique element IDs',
    'heading-order': 'Heading hierarchy',
    'landmark-one-main': 'Main landmark',
  };
  const add = (id, title, description, codeSuggestion, nodes = []) => findings.push({
    id,
    title,
    severity: severityFor(id),
    wcag: wcagByAudit[id] || null,
    wcagCriterion: wcagCriterionFor(id),
    description,
    nodeCount: nodes.length,
    nodes: nodes.slice(0, 12),
    codeSuggestion: suggestions[id] || codeSuggestion,
    ...(id === 'image-alt' ? { helper: { type: 'alt-text', choices: ['Informative: concise text that communicates the image’s meaning in this context.', 'Decorative: alt="" so assistive technology skips the image.', 'Functional: describe the action or destination, such as “Search” for a search button icon.'] } } : {}),
  });
  const selector = (element) => {
    const id = $(element).attr('id');
    if (id && /^[A-Za-z][\w:.-]*$/.test(id)) return `#${id}`;
    const tag = element.tagName?.toLowerCase() || 'element';
    const index = $(element).parent().children(tag).index(element) + 1;
    return `${tag}:nth-of-type(${index})`;
  };
  const node = (element, explanation) => ({ selector: selector(element), html: $.html(element).slice(0, 500), explanation });

  if (!$('html').attr('lang')?.trim()) add('html-has-lang', 'Page language is missing', 'The root html element has no lang attribute, so assistive technology may use the wrong pronunciation rules.', suggestions['html-has-lang'], [node($('html').get(0), 'Set lang to the primary language of this document.')]);
  if (!$('title').first().text().trim()) add('document-title', 'Page title is missing', 'A descriptive document title helps users identify the page in browser tabs and assistive technology.', suggestions['document-title'], [node($('head').get(0) || $('html').get(0), 'Add a meaningful title element.')]);
  const missingAlt = $('img').filter((_, el) => !Object.hasOwn(el.attribs || {}, 'alt')).toArray();
  if (missingAlt.length) add('image-alt', 'Images are missing alternative text', `${missingAlt.length} image(s) have no alt attribute. Decorative images still need alt="".`, suggestions['image-alt'], missingAlt.map((el) => node(el, 'Add informative alt text or an empty alt for decorative imagery.')));
  const unnamedButtons = $('button, input[type="button"], input[type="submit"], input[type="reset"]').filter((_, el) => {
    const $el = $(el);
    return !($el.text().trim() || $el.attr('aria-label')?.trim() || $el.attr('aria-labelledby')?.trim() || $el.attr('title')?.trim() || $el.attr('value')?.trim());
  }).toArray();
  if (unnamedButtons.length) add('button-name', 'Buttons have no accessible name', `${unnamedButtons.length} button(s) have no visible or programmatic name.`, suggestions['button-name'], unnamedButtons.map((el) => node(el, 'Add visible text or an accessible name.')));
  const unnamedLinks = $('a[href]').filter((_, el) => {
    const $el = $(el);
    return !($el.text().trim() || $el.attr('aria-label')?.trim() || $el.attr('aria-labelledby')?.trim() || $el.find('img[alt]').toArray().some((img) => $(img).attr('alt')?.trim()));
  }).toArray();
  if (unnamedLinks.length) add('link-name', 'Links have no accessible name', `${unnamedLinks.length} link(s) have no visible or programmatic name.`, suggestions['link-name'], unnamedLinks.map((el) => node(el, 'Give the link text that describes its destination.')));
  const unlabelledControls = $('input:not([type="hidden"]), select, textarea').filter((_, el) => {
    const $el = $(el);
    const id = $el.attr('id');
    const labelledBy = ($el.attr('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const referencedLabels = labelledBy.some((labelId) => ids.has(labelId));
    const hasExplicitLabel = id && $('label[for]').toArray().some((label) => $(label).attr('for') === id);
    return !($el.attr('aria-label')?.trim() || referencedLabels || hasExplicitLabel || $el.closest('label').length);
  }).toArray();
  if (unlabelledControls.length) add('label', 'Form controls are missing labels', `${unlabelledControls.length} form control(s) have no associated label.`, suggestions.label, unlabelledControls.map((el) => node(el, 'Associate a visible label or an accessible name with this control.')));
  const duplicateIds = new Map();
  $('[id]').each((_, el) => duplicateIds.set($(el).attr('id'), (duplicateIds.get($(el).attr('id')) || 0) + 1));
  const duplicated = [...duplicateIds].filter(([, count]) => count > 1).slice(0, 20).map(([id, count]) => ({ selector: `#${id}`, html: null, explanation: `This id occurs ${count} times; IDs must be unique for labels and ARIA references.` }));
  if (duplicated.length) add('duplicate-id-aria', 'Element IDs are not unique', `${duplicated.length} duplicate id value(s) can break labels and ARIA references.`, { language: 'html', code: '<label for="email">Email</label>\n<input id="email" type="email">\n<!-- Give every id a unique value. -->', note: 'Make each id unique and update all label for and ARIA references to match.' }, duplicated);
  const headingLevels = $('h1,h2,h3,h4,h5,h6').toArray().map((el) => Number(el.tagName.slice(1)));
  const skippedHeading = headingLevels.some((level, index) => index > 0 && level > headingLevels[index - 1] + 1);
  if (skippedHeading) add('heading-order', 'Heading levels skip a hierarchy level', 'The page heading structure skips one or more levels. Check the content hierarchy and heading semantics.', suggestions['heading-order']);
  if (!$('main,[role="main"]').length) add('landmark-one-main', 'Main landmark is missing', 'The page has no main landmark to help assistive technology jump to primary content.', suggestions['landmark-one-main']);

  const failedIds = new Set(findings.map((finding) => finding.id));
  const checks = Object.entries(checkTitles).map(([id, title]) => ({
    id,
    title,
    status: failedIds.has(id) ? 'failed' : 'passed',
    severity: findings.find((finding) => finding.id === id)?.severity || null,
    wcagCriterion: wcagCriterionFor(id),
  }));
  return {
    checkedAt: new Date().toISOString(),
    requestedUrl: url,
    finalUrl: url,
    score: null,
    status: 'static_only',
    engine: 'HTML document checks',
    reason: null,
    testedChecks: checks.length,
    totalChecks: checks.length,
    coveragePercent: 100,
    passedChecks: checks.filter((check) => check.status === 'passed').length,
    failedChecks: findings.length,
    findings,
    checks,
  };
}

export function normalizeLighthouseAccessibility(data, url, strategy = 'mobile', fallbackUrl = url) {
  const lighthouse = data.lighthouseResult || {};
  const category = lighthouse.categories?.accessibility;
  if (!category) throw new Error('Google PageSpeed did not return an accessibility category for this page.');
  const audits = lighthouse.audits || {};
  const checks = (category.auditRefs || []).map((ref) => {
    const audit = audits[ref.id] || {};
    const passed = audit.score === 1;
    const notApplicable = audit.score == null && ['notApplicable', 'informative'].includes(audit.scoreDisplayMode);
    return {
      id: ref.id,
      title: audit.title || ref.id,
      status: passed ? 'passed' : notApplicable ? 'not_applicable' : audit.score == null ? 'not_tested' : 'failed',
      score: audit.score == null ? null : Math.round(audit.score * 100),
      weight: ref.weight ?? 0,
      wcagCriterion: wcagCriterionFor(ref.id),
    };
  });
  const findings = checks.filter((check) => check.status === 'failed').map((check) => lighthouseFinding(check.id, audits[check.id] || {}, check.weight));
  const testedChecks = checks.filter((check) => check.status !== 'not_applicable' && check.status !== 'not_tested').length;
  return {
    checkedAt: data.analysisUTCTimestamp || new Date().toISOString(),
    requestedUrl: url,
    finalUrl: lighthouse.finalDisplayedUrl || fallbackUrl,
    strategy,
    engine: `Google Lighthouse ${lighthouse.lighthouseVersion || ''}`.trim(),
    status: 'tested',
    score: category.score == null ? null : Math.round(category.score * 100),
    passedChecks: checks.filter((check) => check.status === 'passed').length,
    failedChecks: findings.length,
    testedChecks,
    totalChecks: checks.length,
    coveragePercent: checks.length ? Math.round((testedChecks / checks.length) * 100) : 0,
    checks,
    findings,
    limitations: 'Automated checks cannot verify every WCAG requirement. Keyboard, screen reader, content meaning, and task-flow testing still need human review.',
  };
}


function mergeHeadlessResult(result, headless) {
  const checks = new Map((result.checks || []).map((check) => [check.id, check]));
  const priority = { passed: 1, not_applicable: 1, not_tested: 1, manual_review: 2, failed: 3 };
  for (const check of headless.checks || []) {
    const existing = checks.get(check.id);
    if (!existing || (priority[check.status] || 0) > (priority[existing.status] || 0)) checks.set(check.id, check);
  }
  const findings = new Map((result.findings || []).map((finding) => [finding.id, finding]));
  for (const finding of headless.findings || []) {
    const existing = findings.get(finding.id);
    if (!existing) findings.set(finding.id, finding);
    else findings.set(finding.id, { ...existing, ...finding, nodes: [...new Map([...(existing.nodes || []), ...(finding.nodes || [])].map((node) => [`${node.selector || ''}|${node.html || ''}`, node])).values()] });
  }
  const mergedChecks = [...checks.values()], mergedFindings = [...findings.values()];
  const testedChecks = mergedChecks.filter((check) => ['passed', 'failed'].includes(check.status)).length;
  return { ...result, engine: `${result.engine}; ${headless.engine}`, checks: mergedChecks, findings: mergedFindings,
    passedChecks: mergedChecks.filter((check) => check.status === 'passed').length,
    failedChecks: mergedFindings.filter((finding) => finding.status !== 'manual_review').length,
    testedChecks, totalChecks: mergedChecks.length,
    coveragePercent: mergedChecks.length ? Math.round(testedChecks / mergedChecks.length * 100) : 0,
    headless: { engine: headless.engine, finalUrl: headless.finalUrl, keyboard: headless.keyboard, viewportChecks: headless.viewportChecks, skipLinkDetected: headless.skipLinkDetected },
    limitations: `${result.limitations} Rendered-browser check: ${headless.limitations}` };
}

export async function auditPageAccessibility(url, strategy = 'mobile', { includeHeadless = false, userNeeds = null } = {}) {
  let pageHtml = '';
  let pageUrl = url;
  let pageError = null;
  try {
    const page = await getFollowingRedirects(url, {}, 5);
    pageHtml = page.data || '';
    pageUrl = page.finalUrl || url;
    if (page.status < 200 || page.status >= 400) pageError = `The page returned HTTP ${page.status}.`;
  } catch (error) {
    pageError = error.message;
  }

  let lighthouseError = null;
  const addUserNeeds = async (result) => {
    if (!userNeeds?.profiles?.length || !pageHtml) return result;
    const needs = await analyzeAccessibilityLens({
      pages: [{ url: pageUrl, sourceHtml: pageHtml }],
      profiles: userNeeds.profiles,
      task: userNeeds.task,
      includeRendered: false,
    });
    return {
      ...result,
      userNeeds: {
        enabled: true,
        profiles: needs.profiles,
        task: needs.task,
        score: needs.score,
        findings: needs.findings,
        blockers: needs.blockers,
        verdicts: needs.verdicts,
        testedChecks: needs.testedChecks,
        passedChecks: needs.passedChecks,
        coveragePercent: needs.coveragePercent,
        notTested: [
          'The user-needs scores use the fetched HTML for this page. Rendered DOM, keyboard-path, screen-reader, contrast, and viewport checks are only available in the main audit when rendered browser checks run; they are not included in these profile scores.',
          ...(needs.notTested || []).filter((item) => !/rendered DOM, color contrast, keyboard navigation, and viewport checks were unavailable/i.test(item)),
        ],
        limitations: 'Automated check, not a guarantee. These user-needs summaries are based on the page HTML and detected findings; they cannot confirm a complete user journey or replace people testing with assistive technology.',
      },
    };
  };
  if (cfg.psi) {
    try {
      const params = new URLSearchParams();
      params.append('url', url);
      params.append('strategy', strategy);
      params.append('category', 'accessibility');
      params.append('key', cfg.psi);
      const response = await axios.get('https://www.googleapis.com/pagespeedonline/v5/runPagespeed', { timeout: 90000, params });
      const result = normalizeLighthouseAccessibility(response.data, url, strategy, pageUrl);
      if (!includeHeadless) return await addUserNeeds(result);
      const headless = await runHeadlessAccessibility(url, strategy);
      return await addUserNeeds(headless.unavailable ? { ...result, headlessNotice: headless.notice } : mergeHeadlessResult(result, headless));
    } catch (error) {
      lighthouseError = error.response?.data?.error?.message || error.message;
    }
  } else {
    lighthouseError = 'PAGESPEED_API_KEY is not configured; only document-level checks can run.';
  }

  if (!pageHtml) throw new Error(`Could not retrieve the page for document checks. ${pageError || ''} ${lighthouseError || ''}`.trim());
  const result = basicDocumentChecks(pageHtml, pageUrl);
  result.reason = lighthouseError;
  result.fetchWarning = pageError;
  result.limitations = 'This is a limited HTML-only scan. It cannot inspect rendered styles, dynamic content, keyboard behavior, or screen-reader output. Configure PageSpeed Insights for Lighthouse checks and manually review the page.';
  if (!includeHeadless) return await addUserNeeds(result);
  const headless = await runHeadlessAccessibility(url, strategy);
  if (headless.unavailable) result.headlessNotice = headless.notice;
  else Object.assign(result, mergeHeadlessResult(result, headless));
  return await addUserNeeds(result);
}
