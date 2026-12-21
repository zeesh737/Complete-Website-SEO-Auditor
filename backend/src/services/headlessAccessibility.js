import { cfg } from '../config.js';
import { validateURL } from './security.js';
import { wcagCriterionByCode } from './wcag.js';

const focusableSelector = 'a[href],area[href],button,input:not([type="hidden"]),select,textarea,[tabindex]:not([tabindex="-1"])';

export function repeatedFocusIndicatesTrap(visited, focusableCount) {
  return focusableCount > 1 && [...visited.values()].some((count) => count >= 3);
}

export async function capturePagePreview(url, strategy = 'mobile') {
  if (!cfg.accessibilityBrowserWsEndpoint) return null;
  let browser;
  let context;
  try {
    const safeUrl = (await validateURL(url)).url;
    const { chromium } = await import('playwright-core');
    browser = await chromium.connect(cfg.accessibilityBrowserWsEndpoint, { timeout: 20000 });
    const mobile = strategy !== 'desktop';
    context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1365, height: 768 },
      deviceScaleFactor: 1,
      isMobile: mobile,
      serviceWorkers: 'block',
    });
    let requestCount = 0;
    await context.route('**/*', async (route) => {
      const requestUrl = route.request().url();
      requestCount += 1;
      if (requestCount > 160) return route.abort();
      if (/^(data|blob|about):/i.test(requestUrl)) return route.continue();
      try {
        const parsed = new URL(requestUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) return route.abort();
        await validateURL(requestUrl);
        return route.continue();
      } catch {
        return route.abort();
      }
    });
    if (typeof context.routeWebSocket === 'function') {
      await context.routeWebSocket('**/*', (socket) => socket.close({ code: 1008, reason: 'WebSocket blocked by audit safety policy' }));
    }
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const response = await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response || response.status() >= 500) return null;
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    let image = await page.screenshot({ type: 'jpeg', quality: 55, fullPage: false, animations: 'disabled', timeout: 8000 });
    if (image.length > 1_400_000) image = await page.screenshot({ type: 'jpeg', quality: 35, fullPage: false, animations: 'disabled', timeout: 8000 });
    return image.length <= 1_500_000 ? `data:image/jpeg;base64,${image.toString('base64')}` : null;
  } catch {
    return null;
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}

function criterionFromTags(tags = []) {
  for (const tag of tags) {
    const match = String(tag).match(/^wcag(\d)(\d)(\d)$/i);
    if (match) {
      const criterion = wcagCriterionByCode(`${match[1]}.${match[2]}.${match[3]}`);
      if (criterion) return criterion;
    }
  }
  return null;
}

function impactSeverity(impact) {
  return ({ critical: 'critical', serious: 'high', moderate: 'medium', minor: 'low' })[impact] || 'medium';
}

function axeFinding(violation) {
  const criterion = criterionFromTags(violation.tags);
  const nodes = (violation.nodes || []).slice(0, 20).map((node) => {
    const contrast = node.any?.map((check) => check.data).find((data) => data?.fgColor || data?.bgColor || data?.contrastRatio != null);
    return {
      selector: node.target?.join(', ') || null,
      html: node.html || null,
      explanation: node.failureSummary || node.any?.map((check) => check.message).filter(Boolean).join(' ') || null,
      ...(contrast ? { contrast: {
        foreground: contrast.fgColor || null,
        background: contrast.bgColor || null,
        ratio: contrast.contrastRatio ?? null,
        expectedRatio: contrast.expectedContrastRatio ?? null,
      } } : {}),
    };
  });
  const description = violation.description || violation.help || 'The rendered accessibility check found an issue.';
  return {
    id: violation.id,
    title: violation.help || violation.id,
    severity: impactSeverity(violation.impact),
    status: 'failed',
    impact: violation.impact || null,
    wcag: criterion ? `${criterion.id} ${criterion.name}` : null,
    wcagCriterion: criterion,
    description,
    helpUrl: violation.helpUrl || null,
    nodeCount: violation.nodes?.length || 0,
    nodes,
    ...(violation.id === 'image-alt' ? { helper: {
      type: 'alt-text',
      choices: [
        'Informative: concise text that communicates the image’s meaning in this context.',
        'Decorative: alt="" so assistive technology skips the image.',
        'Functional: describe the action or destination, such as “Search” for a search button icon.',
      ],
    } } : {}),
    ...(violation.id.startsWith('color-contrast') ? { contrastAlternatives: [
      { foreground: '#173B72', background: '#FFFFFF', ratio: 10.2, minimumRatio: 4.5, snippet: 'color: #173B72; background-color: #FFFFFF;' },
      { foreground: '#344054', background: '#FFFFFF', ratio: 10.4, minimumRatio: 4.5, snippet: 'color: #344054; background-color: #FFFFFF;' },
      { foreground: '#FFFFFF', background: '#173B72', ratio: 10.2, minimumRatio: 4.5, snippet: 'color: #FFFFFF; background-color: #173B72;' },
    ] } : {}),
    codeSuggestion: {
      language: violation.id.startsWith('color-contrast') ? 'css' : 'html',
      code: violation.id.startsWith('color-contrast')
        ? '/* Example only: confirm against the element’s actual background and states. */\n.text { color: #173B72; background-color: #FFFFFF; }'
        : '<!-- Update the affected element using the rule guidance. -->',
      note: violation.help || 'Fix the affected element and re-run the rendered audit.',
    },
  };
}

function checkFromAxe(item, status) {
  const criterion = criterionFromTags(item.tags);
  return {
    id: item.id,
    title: item.help || item.id,
    status,
    wcagCriterion: criterion,
    score: status === 'passed' ? 100 : status === 'failed' ? 0 : null,
  };
}

async function inspectKeyboard(page) {
  const baseline = await page.locator(focusableSelector).evaluateAll((elements) => elements.map((element) => {
    const style = getComputedStyle(element);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      boxShadow: style.boxShadow,
      borderColor: style.borderColor,
      borderWidth: style.borderWidth,
      backgroundColor: style.backgroundColor,
      textDecorationLine: style.textDecorationLine,
    };
  })).catch(() => []);
  const dialogs = await page.locator('[role="dialog"][aria-modal="true"]').count().catch(() => 0);
  await page.evaluate(() => document.activeElement?.blur()).catch(() => {});
  const sequence = [];
  const visited = new Map();
  const focusCandidates = new Map();
  let trapDetected = false;
  const maxSteps = Math.min(40, Math.max(8, baseline.length * 2));

  for (let step = 0; step < maxSteps; step += 1) {
    await page.keyboard.press('Tab').catch(() => {});
    const active = await page.evaluate(({ selector, baselineStyles }) => {
      const element = document.activeElement;
      const elements = [...document.querySelectorAll(selector)];
      const style = element ? getComputedStyle(element) : null;
      const outlineVisible = style && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 && style.outlineColor !== 'transparent';
      return {
        index: elements.indexOf(element),
        tag: element?.tagName?.toLowerCase() || null,
        role: element?.getAttribute?.('role') || null,
        id: element?.id || null,
        focusVisible: element?.matches?.(':focus-visible') || false,
        outlineVisible: Boolean(outlineVisible),
        boxShadowVisible: Boolean(style && style.boxShadow !== 'none'),
        borderChanged: Boolean(style && elements.indexOf(element) >= 0 && (
          style.borderColor !== baselineStyles[elements.indexOf(element)]?.borderColor ||
          style.borderWidth !== baselineStyles[elements.indexOf(element)]?.borderWidth
        )),
        backgroundChanged: Boolean(style && elements.indexOf(element) >= 0 && style.backgroundColor !== baselineStyles[elements.indexOf(element)]?.backgroundColor),
      };
    }, { selector: focusableSelector, baselineStyles: baseline }).catch(() => null);
    if (!active?.tag || active.tag === 'body' || active.tag === 'html') continue;
    sequence.push({ tag: active.tag, role: active.role, id: active.id || null });
    const visitCount = (visited.get(active.index) || 0) + 1;
    visited.set(active.index, visitCount);
    if (active.index >= 0 && active.focusVisible && !active.outlineVisible && !active.boxShadowVisible && !active.borderChanged && !active.backgroundChanged) {
      focusCandidates.set(active.index, active);
    }
    if (active.index >= 0 && visitCount >= 3 && repeatedFocusIndicatesTrap(visited, baseline.length)) {
      trapDetected = true;
      break;
    }
  }

  return { sequence: sequence.slice(0, 40), focusCandidates: [...focusCandidates.values()], dialogOpen: dialogs > 0, focusableCount: baseline.length, trapDetected };
}


// Text-spacing overrides can expose clipping. This is a bounded review of
// visible elements with clipped overflow, and cannot establish conformance.
async function inspectTextSpacing(page) {
  return page.evaluate(() => {
    const candidates = [...document.querySelectorAll('body *')].slice(0, 4000);
    const measure = () => candidates.map((element) => {
      const style = getComputedStyle(element);
      if (!['hidden', 'clip'].some((value) => style.overflowX === value || style.overflowY === value)) return 0;
      if (!element.getClientRects().length || !element.textContent?.trim()) return 0;
      return Math.max(0, element.scrollWidth - element.clientWidth, element.scrollHeight - element.clientHeight);
    });
    const before = measure();
    const style = document.createElement('style');
    style.textContent = '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }';
    document.head.appendChild(style);
    if (!style.sheet) { style.remove(); return null; }
    try {
      const after = measure();
      return candidates.flatMap((element, index) => after[index] > 2 && after[index] > before[index] + 2 ? [{
        selector: element.id ? '#' + CSS.escape(element.id) : element.tagName.toLowerCase(),
        overflowPx: Math.round(after[index])
      }] : []).slice(0, 12);
    } finally { style.remove(); }
  }).catch(() => null);
}

export async function runHeadlessAccessibility(url, strategy = 'mobile') {
  if (!cfg.accessibilityBrowserWsEndpoint) {
    return { unavailable: true, notice: 'The rendered browser check is optional and not configured. Set ACCESSIBILITY_BROWSER_WS_ENDPOINT on the backend to enable Playwright + axe-core.' };
  }
  let browserEndpoint;
  try {
    browserEndpoint = new URL(cfg.accessibilityBrowserWsEndpoint);
  } catch {
    return { unavailable: true, notice: 'Rendered browser checks could not run: ACCESSIBILITY_BROWSER_WS_ENDPOINT must be a complete ws:// or wss:// browser WebSocket URL.' };
  }
  if (!['ws:', 'wss:'].includes(browserEndpoint.protocol) || !browserEndpoint.hostname) {
    return { unavailable: true, notice: 'Rendered browser checks could not run: ACCESSIBILITY_BROWSER_WS_ENDPOINT must be a complete ws:// or wss:// browser WebSocket URL, including its host.' };
  }

  const { chromium } = await import('playwright-core');
  const AxeBuilder = (await import('@axe-core/playwright')).default;
  let browser;
  let context;
  try {
    await validateURL(url);
    browser = await chromium.connect(cfg.accessibilityBrowserWsEndpoint, { timeout: 20000 });
    context = await browser.newContext({
      viewport: strategy === 'mobile' ? { width: 390, height: 844 } : { width: 1365, height: 900 },
      deviceScaleFactor: strategy === 'mobile' ? 1 : 1,
      isMobile: strategy === 'mobile',
      userAgent: cfg.ua,
      serviceWorkers: 'block',
    });
    let requestCount = 0;
    await context.route('**/*', async (route) => {
      const requestUrl = route.request().url();
      requestCount += 1;
      if (requestCount > 160) return route.abort();
      if (/^(data|blob|about):/i.test(requestUrl)) return route.continue();
      try {
        const parsed = new URL(requestUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) return route.abort();
        await validateURL(requestUrl);
        return route.continue();
      } catch {
        return route.abort();
      }
    });
    if (typeof context.routeWebSocket === 'function') {
      await context.routeWebSocket('**/*', (socket) => socket.close({ code: 1008, reason: 'WebSocket blocked by audit safety policy' }));
    }
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response) throw new Error('The browser could not load the page.');
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const checks = [
      ...axeResults.passes.map((item) => checkFromAxe(item, 'passed')),
      ...axeResults.violations.map((item) => checkFromAxe(item, 'failed')),
      ...axeResults.incomplete.map((item) => checkFromAxe(item, 'manual_review')),
      ...axeResults.inapplicable.map((item) => checkFromAxe(item, 'not_applicable')),
    ];
    const checkMap = new Map(checks.map((check) => [check.id, check]));
    const findings = axeResults.violations.map(axeFinding);
    // Enhanced contrast is AAA. Keep it separate from the AA findings and
    // scores, and omit nodes already reported by the minimum contrast rule.
    const enhanced = await new AxeBuilder({ page }).withRules(['color-contrast-enhanced']).analyze().catch(() => null);
    if (enhanced) {
      const minimumSelectors = new Set(axeResults.violations.filter((item) => item.id === 'color-contrast')
        .flatMap((item) => item.nodes.map((node) => JSON.stringify(node.target))));
      for (const violation of enhanced.violations) {
        const nodes = violation.nodes.filter((node) => !minimumSelectors.has(JSON.stringify(node.target)));
        if (!nodes.length) continue;
        const advisory = axeFinding({ ...violation, nodes });
        findings.push({ ...advisory, severity: 'low', status: 'manual_review',
          title: 'Enhanced text contrast review (WCAG AAA)',
          wcag: '1.4.6 Contrast (Enhanced)', wcagCriterion: wcagCriterionByCode('1.4.6'),
          description: 'These text pairs fall below the enhanced AAA contrast target. Review them separately from the AA minimum.' });
      }
      checkMap.set('enhanced-contrast-review', { id: 'enhanced-contrast-review', title: 'Enhanced text contrast (AAA advisory)',
        status: enhanced.violations.length ? 'manual_review' : 'passed', wcagCriterion: wcagCriterionByCode('1.4.6'), score: null });
    }
    const spacing = await inspectTextSpacing(page);
    checkMap.set('text-spacing-review', { id: 'text-spacing-review', title: 'Text spacing override review',
      status: spacing === null ? 'not_tested' : 'manual_review', wcagCriterion: wcagCriterionByCode('1.4.12'), score: null });
    if (spacing?.length) findings.push({ id: 'text-spacing-review', title: 'Review clipping with increased text spacing',
      severity: 'medium', status: 'manual_review', wcag: '1.4.12 Text Spacing', wcagCriterion: wcagCriterionByCode('1.4.12'),
      description: 'Some clipped elements overflowed more after text-spacing overrides. Verify whether content or functionality is lost.',
      nodeCount: spacing.length, nodes: spacing.map((item) => ({ selector: item.selector, html: null, explanation: 'Clipped overflow after spacing override: ' + item.overflowPx + 'px.' })),
      codeSuggestion: { language: 'css', code: '.text-container { height: auto; overflow: visible; }', note: 'Allow text to wrap and containers to grow when users adjust spacing.' } });
    const uppercase = await page.locator('p, li, button, a, h1, h2, h3, h4').evaluateAll((elements) =>
      elements.filter((element) => {
        if (element.children.length || !element.getClientRects().length) return false;
        const text = (element.textContent || '').trim();
        const letters = text.replace(/[^A-Za-z]/g, '');
        return letters.length >= 16 && text.split(/\s+/).length >= 4 &&
          (getComputedStyle(element).textTransform === 'uppercase' || letters === letters.toUpperCase());
      }).slice(0, 12).map((element) => ({
        selector: element.id ? '#' + CSS.escape(element.id) : element.tagName.toLowerCase(),
        text: element.textContent.trim().slice(0, 100)
      }))
    ).catch(() => []);
    if (uppercase.length) {
      checkMap.set('uppercase-reading-review', { id: 'uppercase-reading-review', title: 'Review long uppercase text', status: 'manual_review', score: null, wcagCriterion: null });
      findings.push({ id: 'uppercase-reading-review', title: 'Review long uppercase text for readability', severity: 'low',
        status: 'manual_review', wcag: 'Readability best practice', wcagCriterion: null,
        description: 'Long passages in uppercase can be harder to read. This is an advisory readability check, not an automatic WCAG failure.',
        nodeCount: uppercase.length, nodes: uppercase.map((item) => ({ selector: item.selector, html: null, explanation: item.text })),
        codeSuggestion: { language: 'css', code: '.body-copy { text-transform: none; }', note: 'Prefer sentence case for longer passages where practical.' } });
    }
    const keyboard = await inspectKeyboard(page);
    const keyboardTrapCriterion = wcagCriterionByCode('2.1.2');
    checkMap.set('keyboard-trap-review', { id: 'keyboard-trap-review', title: 'Keyboard can move through the page', status: keyboard.trapDetected ? 'failed' : 'passed', wcagCriterion: keyboardTrapCriterion, score: keyboard.trapDetected ? 0 : 100 });
    if (keyboard.trapDetected) findings.push({
      id: 'keyboard-trap-review', title: 'Keyboard focus appears trapped', severity: 'high', wcag: '2.1.2 No Keyboard Trap', wcagCriterion: keyboardTrapCriterion,
      description: 'Repeated Tab presses returned to the same control before the scan could move through the other focusable controls. This can stop someone using only a keyboard from completing a page task.',
      nodeCount: 1, nodes: [{ selector: keyboard.sequence.at(-1)?.id ? `#${keyboard.sequence.at(-1).id}` : 'body', html: null, explanation: 'The same focus target was observed repeatedly during keyboard navigation.' }],
      codeSuggestion: { language: 'javascript', code: "dialog.addEventListener('keydown', (event) => {\n  if (event.key === 'Escape') closeDialog();\n  // Keep focus inside a modal only while it is open, then return it to the trigger.\n});", note: 'If this is a modal dialog, keep focus inside only while it is open, provide a working close action, and return focus to the opener when it closes. Otherwise, remove the focus trap.' },
    });
    {
      const criterion = wcagCriterionByCode('2.4.7');
      const finding = {
        id: 'keyboard-focus-indicator-review',
        title: 'Check the visibility of keyboard focus indicators',
        severity: 'medium',
        wcag: '2.4.7 Focus Visible',
        wcagCriterion: criterion,
        description: keyboard.focusCandidates.length
          ? 'The scan could not detect a common focus indicator on some keyboard-focused controls. This is a heuristic; verify each state visually before treating it as a confirmed failure.'
          : 'No obvious missing focus indicator was detected by this heuristic. Review focus visibility and contrast visually because browser styles and complex components can affect detection.',
        status: keyboard.focusCandidates.length ? 'failed' : 'manual_review',
        nodeCount: keyboard.focusCandidates.length,
        nodes: keyboard.focusCandidates.slice(0, 12).map((node) => ({ selector: node.id ? `#${node.id}` : node.tag, html: null, explanation: 'Focused by keyboard; no common focus indicator was detected.' })),
        codeSuggestion: { language: 'css', code: ':focus-visible { outline: 3px solid #1d4ed8; outline-offset: 3px; }', note: 'Use a visible focus style with sufficient contrast and verify it against every component background.' },
      };
      if (keyboard.focusCandidates.length) findings.push(finding);
      checkMap.set(finding.id, { id: finding.id, title: finding.title, status: 'manual_review', wcagCriterion: criterion, score: null });
    }

    const viewportResults = [];
    const originalViewport = page.viewportSize();
    for (const width of [320, 640, 768, 1280]) {
      await page.setViewportSize({ width, height: Math.min(originalViewport?.height || 900, 900) });
      const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
      viewportResults.push({ width, overflowPx: Math.max(0, dimensions.scrollWidth - dimensions.width) });
    }
    if (originalViewport) await page.setViewportSize(originalViewport);
    const overflow = viewportResults.find((item) => item.width === 320 && item.overflowPx > 2);
    const reflowCriterion = wcagCriterionByCode('1.4.10');
    const reflowCheck = { id: 'viewport-reflow-320px', title: 'Page reflow at 320 CSS pixels', status: overflow ? 'failed' : 'passed', wcagCriterion: reflowCriterion, score: overflow ? 0 : 100 };
    checkMap.set(reflowCheck.id, reflowCheck);
    if (overflow) findings.push({
      id: reflowCheck.id,
      title: 'Horizontal overflow at a narrow viewport',
      severity: 'medium',
      wcag: '1.4.10 Reflow',
      wcagCriterion: reflowCriterion,
      description: `The document is ${overflow.overflowPx}px wider than the viewport at 320 CSS pixels. Review this as a reflow candidate; data tables, maps and other content with two-dimensional layouts may need a different manual assessment.`,
      nodeCount: 1,
      nodes: [{ selector: 'html', html: null, explanation: `Viewport width ${overflow.width}px; document width ${overflow.width + overflow.overflowPx}px.` }],
      codeSuggestion: { language: 'css', code: 'img, video, iframe { max-width: 100%; }\n.content { min-width: 0; overflow-wrap: anywhere; }', note: 'Find the specific wide element and make it reflow or provide an accessible two-dimensional alternative where allowed.' },
    });
    const zoomOverflow = viewportResults.find((item) => item.width === 640 && item.overflowPx > 2);
    const zoomCheck = { id: 'viewport-zoom-200', title: 'Layout at an approximately 200% zoom width', status: zoomOverflow ? 'failed' : 'passed', wcagCriterion: reflowCriterion, score: zoomOverflow ? 0 : 100 };
    checkMap.set(zoomCheck.id, zoomCheck);
    if (zoomOverflow) findings.push({
      id: zoomCheck.id, title: 'Horizontal overflow at a 200% zoom-width simulation', severity: 'medium', wcag: '1.4.10 Reflow', wcagCriterion: reflowCriterion,
      description: `The page is ${zoomOverflow.overflowPx}px wider than a 640 CSS-pixel viewport, used as a practical 200% zoom-width simulation for a 1280 CSS-pixel viewport. Confirm the result in a browser at 200% zoom.`,
      nodeCount: 1, nodes: [{ selector: 'html', html: null, explanation: `Viewport width ${zoomOverflow.width}px; document width ${zoomOverflow.width + zoomOverflow.overflowPx}px.` }],
      codeSuggestion: { language: 'css', code: 'img, video, iframe { max-width: 100%; }\n.content { min-width: 0; overflow-wrap: anywhere; }', note: 'Find and fix the element forcing horizontal scrolling. Confirm the page at 200% browser zoom.' },
    });
    const smallTargets = await page.locator('a[href],button,input,select,textarea,[role="button"],[role="link"]').evaluateAll((elements) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { selector: element.id ? `#${element.id}` : element.tagName.toLowerCase(), width: Math.round(rect.width), height: Math.round(rect.height), label: (element.textContent || element.getAttribute('aria-label') || '').trim().slice(0, 80) };
    })).catch(() => []);
    const undersizedTargets = smallTargets.filter((target) => target.width > 0 && target.height > 0 && (target.width < 24 || target.height < 24)).slice(0, 12);
    const tightTargets = smallTargets.filter((target) => target.width >= 24 && target.height >= 24 && (target.width < 44 || target.height < 44)).slice(0, 12);
    checkMap.set('target-size-24', { id: 'target-size-24', title: 'Interactive targets meet the 24 by 24 CSS pixel minimum', status: undersizedTargets.length ? 'manual_review' : 'passed', wcagCriterion: wcagCriterionByCode('2.5.8'), score: undersizedTargets.length ? null : 100 });
    if (undersizedTargets.length) findings.push({ id: 'target-size-24', title: 'Review targets smaller than 24 by 24 pixels', severity: 'medium', status: 'manual_review', wcag: '2.5.8 Target Size (Minimum)', wcagCriterion: wcagCriterionByCode('2.5.8'), description: `${undersizedTargets.length} visible interactive target(s) are below 24 CSS pixels in at least one dimension. WCAG allows some exceptions and spacing alternatives, so verify each target in context.`, nodeCount: undersizedTargets.length, nodes: undersizedTargets.map((item) => ({ selector: item.selector, html: null, explanation: `${item.width} × ${item.height} CSS pixels${item.label ? `; ${item.label}` : ''}.` })), codeSuggestion: { language: 'css', code: '.control { min-width: 24px; min-height: 24px; }\n/* For comfortable touch use about 44px or more. */', note: 'Increase the target or provide enough spacing to meet the WCAG target-size exception. Check the surrounding layout and touch use.' } });
    checkMap.set('target-size-comfort-review', { id: 'target-size-comfort-review', title: 'Review controls smaller than 44 by 44 pixels for touch comfort', status: tightTargets.length ? 'manual_review' : 'passed', wcagCriterion: wcagCriterionByCode('2.5.5'), score: tightTargets.length ? null : 100 });
    if (tightTargets.length) findings.push({ id: 'target-size-comfort-review', title: 'Some controls may feel tight on touch screens', severity: 'low', wcag: 'Touch comfort review', wcagCriterion: wcagCriterionByCode('2.5.5'), status: 'manual_review', description: `${tightTargets.length} visible controls are smaller than 44 CSS pixels in at least one dimension. This is a comfort recommendation, not a WCAG 2.2 AA failure by itself.`, nodeCount: tightTargets.length, nodes: tightTargets.map((item) => ({ selector: item.selector, html: null, explanation: `${item.width} × ${item.height} CSS pixels${item.label ? `; ${item.label}` : ''}.` })), codeSuggestion: { language: 'css', code: '.control { min-width: 44px; min-height: 44px; }', note: 'Consider a larger touch area or more spacing, especially for frequently used controls.' } });
    const skipLinkFound = await page.locator('a[href^="#"]').evaluateAll((links) => links.some((link) => /skip|main content/i.test(`${link.textContent} ${link.getAttribute('aria-label') || ''}`))).catch(() => false);
    const skipCriterion = wcagCriterionByCode('2.4.1');
    checkMap.set('bypass-blocks-review', { id: 'bypass-blocks-review', title: 'Bypass repeated content', status: 'manual_review', wcagCriterion: skipCriterion, score: null });
    const completedChecks = [...checkMap.values()];
    const testedChecks = completedChecks.filter((check) => ['passed', 'failed'].includes(check.status)).length;
    // Capture the viewport around a representative affected element. The overlay
    // is removed after each capture so it cannot affect subsequent checks.
    for (const finding of findings.filter((item) => item.nodes?.some((node) => node.selector)).slice(0, 5)) {
      const node = finding.nodes.find((item) => item.selector);
      let overlay;
      try {
        const target = page.locator(node.selector).first();
        if (!await target.count()) continue;
        await target.scrollIntoViewIfNeeded({ timeout: 1500 });
        const box = await target.boundingBox();
        const viewport = page.viewportSize();
        if (!box || !viewport || box.width < 1 || box.height < 1) continue;
        const left = Math.max(0, box.x - 3);
        const top = Math.max(0, box.y - 3);
        const right = Math.min(viewport.width, box.x + box.width + 3);
        const bottom = Math.min(viewport.height, box.y + box.height + 3);
        if (right <= left || bottom <= top) continue;
        overlay = await page.evaluateHandle(({ left, top, right, bottom }) => {
          const marker = document.createElement('div');
          marker.setAttribute('aria-hidden', 'true');
          marker.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:3px solid #e11d48;background:rgba(225,29,72,.10);border-radius:4px;';
          Object.assign(marker.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
          document.documentElement.appendChild(marker);
          return marker;
        }, { left, top, right, bottom });
        let screenshot = await page.screenshot({ type: 'jpeg', quality: 48, fullPage: false, animations: 'disabled', timeout: 4000 });
        if (screenshot.length > 450_000) screenshot = await page.screenshot({ type: 'jpeg', quality: 30, fullPage: false, animations: 'disabled', timeout: 4000 });
        if (screenshot.length <= 450_000) finding.visualReference = {
          mimeType: 'image/jpeg',
          data: screenshot.toString('base64'),
          selector: node.selector,
          note: 'The red box marks a representative affected element. Use the selector to locate it in the code.',
        };
      } catch {
        // Dynamic pages can change during capture. Keep the text finding.
      } finally {
        if (overlay) {
          await overlay.evaluate((marker) => marker.remove()).catch(() => {});
          await overlay.dispose().catch(() => {});
        }
      }
    }
    return {
      checkedAt: new Date().toISOString(),
      requestedUrl: url,
      finalUrl: page.url(),
      strategy,
      engine: 'Playwright + axe-core rendered DOM',
      status: 'tested',
      score: null,
      passedChecks: completedChecks.filter((check) => check.status === 'passed').length,
      failedChecks: findings.filter((finding) => finding.status === 'failed').length,
      testedChecks,
      totalChecks: completedChecks.length,
      coveragePercent: completedChecks.length ? Math.round((testedChecks / completedChecks.length) * 100) : 0,
      checks: completedChecks,
      findings,
      keyboard: { focusableCount: keyboard.focusableCount, tabSequence: keyboard.sequence, modalDetected: keyboard.dialogOpen, trapDetected: keyboard.trapDetected },
      viewportChecks: viewportResults,
      skipLinkDetected: skipLinkFound,
      requestLimit: 160,
      limitations: 'Axe and browser heuristics test the rendered page and selected viewport states. They cannot establish full WCAG conformance or determine whether every image description, reading order or task flow is meaningful. Human keyboard and assistive-technology review is still required.',
    };
  } catch {
    return { unavailable: true, notice: 'Rendered browser checks could not run. Check the backend logs and browser endpoint configuration; the base accessibility audit results are still available.' };
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}
