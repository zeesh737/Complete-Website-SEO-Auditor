import * as cheerio from 'cheerio';
import { basicDocumentChecks } from '../../../services/accessibility.js';
import { runHeadlessAccessibility } from '../../../services/headlessAccessibility.js';
import { ACCESSIBILITY_PROFILES, ACCESSIBILITY_TASKS, normalizeAccessibilityFinding, profileVerdicts } from '../contracts.js';

function mediaFindings(page) {
  const $ = cheerio.load(page.sourceHtml || '');
  const findings = [];
  const autoplayMedia = $('video[autoplay],audio[autoplay]').toArray();
  if (autoplayMedia.length) findings.push({
    id: 'media-autoplay-review', title: 'Check automatically playing media', severity: 'low',
    description: `${autoplayMedia.length} audio or video element(s) start automatically. Check that users can pause, stop, or control playback, and that the page respects reduced-motion preferences.`,
    nodes: autoplayMedia.slice(0, 8).map((el) => ({ selector: el.attribs?.id ? `#${el.attribs.id}` : el.tagName, html: $.html(el).slice(0, 500), explanation: 'The media element has an autoplay attribute.' })),
    codeSuggestion: { language: 'html', code: '<video controls preload="metadata" src="demo.mp4"></video>', note: 'Avoid autoplay. If motion starts automatically, provide a clear pause or stop control and respect prefers-reduced-motion.' },
  });
  const inlineCss = $('style').map((_, style) => $(style).text()).get().join('\n');
  if (/@keyframes|animation\s*:/i.test(inlineCss) && !/prefers-reduced-motion/i.test(inlineCss)) findings.push({
    id: 'reduced-motion-review', title: 'Review motion preferences', severity: 'low',
    description: 'The page includes inline animation rules but no reduced-motion override was found in its inline styles. Linked stylesheets could not be confirmed from this HTML check.',
    nodes: [{ selector: 'style', html: null, explanation: 'Inline animation rules were found without a prefers-reduced-motion rule in the same page HTML.' }],
    codeSuggestion: { language: 'css', code: '@media (prefers-reduced-motion: reduce) {\n  *, *::before, *::after {\n    animation-duration: 0.01ms !important;\n    animation-iteration-count: 1 !important;\n    scroll-behavior: auto !important;\n  }\n}', note: 'Provide a reduced-motion experience and review whether each animation communicates information.' },
  });
  const videosWithoutCaptions = $('video').filter((_, video) => !$(video).find('track[kind="captions"],track[kind="subtitles"]').length).toArray();
  if (videosWithoutCaptions.length) findings.push({
    id: 'video-captions', title: 'Video captions were not found', severity: 'high',
    description: `${videosWithoutCaptions.length} video(s) do not include a captions or subtitles track in the page HTML. People who are deaf or hard of hearing may miss spoken information.`,
    nodes: videosWithoutCaptions.slice(0, 12).map((el) => ({ selector: el.attribs?.id ? `#${el.attribs.id}` : 'video', html: $.html(el).slice(0, 500), explanation: 'No captions track was found in this video element.' })),
    codeSuggestion: { language: 'html', code: '<video controls><source src="demo.mp4" type="video/mp4"><track kind="captions" src="demo.en.vtt" srclang="en" label="English" default></video>', note: 'Provide accurate captions for speech and important sounds. Review timing and speaker labels.' },
  });
  const audioWithoutTranscript = $('audio').filter((_, audio) => !$(audio).attr('aria-describedby') && !$(audio).closest('figure').find('figcaption').length).toArray();
  if (audioWithoutTranscript.length) findings.push({
    id: 'audio-transcript-review', title: 'Check audio for a text alternative', severity: 'medium',
    description: `${audioWithoutTranscript.length} audio player(s) have no nearby transcript reference detected. Provide a text version when the recording contains information.`,
    nodes: audioWithoutTranscript.slice(0, 12).map((el) => ({ selector: el.attribs?.id ? `#${el.attribs.id}` : 'audio', html: $.html(el).slice(0, 500), explanation: 'No associated transcript reference was detected.' })),
    codeSuggestion: { language: 'html', code: '<audio controls src="interview.mp3"></audio>\n<p><a href="interview-transcript.html">Read the interview transcript</a></p>', note: 'Link a complete transcript next to the player. This is a review prompt; some audio may not need a transcript.' },
  });
  return findings;
}

function taskBlockers(pages, task) {
  const blockers = [];
  if (['sign_up', 'log_in', 'buy'].includes(task)) {
    for (const page of pages) {
      const $ = cheerio.load(page.sourceHtml || '');
      $('form').each((_, form) => {
        const controls = $(form).find('input:not([type="hidden"]),select,textarea,button,[role="button"]').toArray();
        if (!controls.length) return;
        const unnamed = controls.filter((el) => {
          const $el = $(el), id = $el.attr('id');
          return !($el.text().trim() || $el.attr('aria-label') || $el.attr('aria-labelledby') || $el.attr('title') || (id && $(`label[for="${id}"]`).length) || $el.closest('label').length);
        });
        if (unnamed.length === controls.length) blockers.push({
          id: `task-form-without-names:${page.url}`,
          ruleId: 'task-form-without-names', severity: 'blocker', pageUrl: page.url,
          elementSelector: 'form', title: 'The task form has no named controls',
          message: 'Every control in this form appears to lack a visible or programmatic name. A screen reader may not be able to identify where to enter information or submit the task.',
          evidence: { snippet: $.html(form).slice(0, 1000), explanation: `${controls.length} controls checked; none had a detected accessible name.`, screenshotRef: null },
          fixSuggestion: { language: 'html', code: '<label for="email">Email address</label><input id="email" name="email" type="email">', note: 'Give each field a visible label and each action button a clear name.' },
          profiles: ['screen_reader'], blockerTasks: [task], workaround: 'Try the site’s support contact if you cannot identify or submit the form.',
        });
      });
    }
  }
  if (task === 'contact') {
    const $ = cheerio.load(pages.map((page) => page.sourceHtml || '').join(' '));
    const hasPhone = $('a[href^="tel:"]').length > 0 || /\+?\d[\d ()-]{7,}/.test($.text());
    const hasAlternative = $('a[href^="mailto:"],a[href*="chat" i],a[href*="support" i],a[href*="contact" i]').length > 0 || $('form').length > 0;
    if (hasPhone && !hasAlternative) blockers.push({
      id: 'contact-phone-only', ruleId: 'contact-phone-only', severity: 'blocker', pageUrl: pages[0]?.url || '',
      elementSelector: 'a[href^="tel:"]', title: 'Contact may require a phone call',
      message: 'The scanned pages show a phone contact method, but no email, chat, or contact form was found. Deaf users may not be able to use this route.',
      evidence: { snippet: 'Phone contact found; no alternative contact link or form was detected in scanned pages.', explanation: 'This site-wide search is a heuristic. Check the full site before relying on it.', screenshotRef: null },
      fixSuggestion: { language: 'html', code: '<a href="mailto:help@example.com">Email support</a>', note: 'Offer a written contact option alongside phone support.' },
      profiles: ['hard_of_hearing'], blockerTasks: ['contact'], workaround: 'If available, use a contact option on another page or ask someone to call on your behalf.',
    });
  }
  return blockers;
}

function toOwnerFinding(item, pageUrl) {
  const finding = normalizeAccessibilityFinding(item, pageUrl);
  finding.workaround = /caption|transcript|phone-only/.test(item.id || '') ? 'Look for a written alternative or contact option elsewhere on the site.' : null;
  return finding;
}

export async function analyzeAccessibilityLens({ pages = [], profiles = ACCESSIBILITY_PROFILES, task = 'browse', includeRendered = true } = {}) {
  const safeProfiles = [...new Set(profiles)].filter((profile) => ACCESSIBILITY_PROFILES.includes(profile));
  const safeTask = ACCESSIBILITY_TASKS.includes(task) ? task : 'browse';
  const findings = [];
  const checks = [];
  const renderedPages = [];
  for (const page of pages.slice(0, 10)) {
    const html = page.sourceHtml || '';
    if (html) {
      const documentResult = basicDocumentChecks(html, page.url);
      checks.push(...(documentResult.checks || []).map((check) => ({ ...check, pageUrl: page.url })));
      findings.push(...(documentResult.findings || []).map((item) => toOwnerFinding(item, page.url)));
      findings.push(...mediaFindings(page).map((item) => toOwnerFinding(item, page.url)));
      const $ = cheerio.load(html);
      const phoneOnly = $('a[href^="tel:"]').length && !$('a[href^="mailto:"],form,a[href*="chat" i],a[href*="support" i]').length;
      if (phoneOnly) checks.push({ id: 'alternative-contact', title: 'Non-phone contact option', pageUrl: page.url, status: 'manual_review', score: null });
    }
    if (includeRendered) {
      const rendered = await runHeadlessAccessibility(page.url, 'mobile');
      if (!rendered.unavailable) {
        renderedPages.push({ pageUrl: page.url, checks: rendered.checks || [], viewportChecks: rendered.viewportChecks || [], keyboard: rendered.keyboard || null });
        checks.push(...(rendered.checks || []).map((check) => ({ ...check, pageUrl: page.url })));
        findings.push(...(rendered.findings || []).map((item) => toOwnerFinding(item, page.url)));
      }
    }
  }
  const unique = new Map();
  for (const finding of findings) unique.set(`${finding.ruleId}:${finding.pageUrl}:${finding.elementSelector || ''}`, finding);
  const blockers = taskBlockers(pages.slice(0, 10), safeTask);
  const allFindings = [...unique.values(), ...blockers];
  const tested = checks.filter((check) => ['passed', 'failed'].includes(check.status));
  const failedIds = new Set(tested.filter((check) => check.status === 'failed').map((check) => `${check.id}:${check.pageUrl}`));
  const passedCount = tested.filter((check) => !failedIds.has(`${check.id}:${check.pageUrl}`)).length;
  const score = tested.length ? Math.round((passedCount / tested.length) * 100) : null;
  const verdicts = profileVerdicts(allFindings, safeProfiles, safeTask);
  return {
    lens: 'accessibility', score, findings: allFindings, evidence: allFindings.map((finding) => finding.evidence), blockers,
    checks, testedChecks: tested.length, passedChecks: passedCount,
    coveragePercent: checks.length ? Math.round((tested.length / checks.length) * 100) : 0,
    mode: safeProfiles.length ? 'user' : 'owner', task: safeTask, profiles: safeProfiles, verdicts,
    renderedPages,
    notTested: [
      ...(renderedPages.length ? [] : ['Rendered DOM, color contrast, keyboard navigation, and viewport checks were unavailable because a Playwright browser endpoint was not configured or could not be reached.']),
      'Image description quality requires context and a human review; missing or empty alternatives can be flagged automatically, but useful wording cannot be confirmed reliably.',
      'Keyboard task completion, screen-reader behavior, CAPTCHA alternatives, session timeouts, and real user experience need manual testing.',
      'Automated checks cannot confirm legal compliance or guarantee that a site works for every person.',
    ],
    limitations: 'Automated check, not a guarantee. Some problems can only be found by people using the site. No major problems found in what we could test is not a claim of full accessibility.',
  };
}
