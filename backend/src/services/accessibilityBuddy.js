import { createHash } from 'node:crypto';
import { z } from 'zod';
import * as cheerio from 'cheerio';
import { AccessibilityCache } from '../models.js';
import { cfg } from '../config.js';
import { validateURL } from './security.js';
import { robots } from './discovery.js';
import { crawl } from './crawler.js';
import { analyzeAccessibilityLens } from '../lib/lenses/accessibility/index.js';
import { profileVerdicts } from '../lib/lenses/contracts.js';
import { accessibilityAltReviewSystem } from '../lib/prompts/accessibility.js';
import { getFollowingRedirects } from './http.js';

const altReviewSchema = z.object({ items: z.array(z.object({
  index: z.number().int().min(0).max(3),
  rating: z.enum(['good', 'unclear', 'misleading']),
  explanation: z.string().min(1).max(400),
  suggestedAlt: z.string().max(240),
})).max(4) });

function cacheKey(url, task, profiles) {
  const parsed = new URL(url);
  const normalized = `${parsed.origin}${parsed.pathname}`;
  // Bump the cache version when result scope changes so page-level results do
  // not reuse older site-wide responses for the same URL and task.
  return createHash('sha256').update(JSON.stringify({ normalized, task, profiles: [...profiles].sort(), version: 2 })).digest('hex');
}

function cacheSafeResult(result) {
  return {
    ...result,
    fromCache: true,
    findings: (result.findings || []).map((finding) => ({
      ...finding,
      evidence: { ...finding.evidence, snippet: null, explanation: null, screenshotRef: null },
    })),
    evidence: [],
    renderedPages: [],
  };
}

async function addClaudeAltQuality(result, pages) {
  if (!cfg.anthropicApiKey) {
    result.altTextReview = { status: 'not_configured', message: 'Sampled alt-text quality review needs ANTHROPIC_API_KEY; basic missing-alt checks still run.' };
    return result;
  }
  const candidates = [];
  for (const page of pages) {
    const $ = cheerio.load(page.sourceHtml || '');
    $('img[alt]').each((_, element) => {
      if (candidates.length >= 4) return false;
      const alt = String($(element).attr('alt') || '').trim();
      let imageUrl;
      try { imageUrl = new URL($(element).attr('src') || $(element).attr('data-src') || '', page.url).href; } catch { return; }
      const src = page.images?.find((image) => image.src === imageUrl)?.src;
      if (!alt || !src || /logo|icon|sprite|avatar/i.test(`${src} ${$(element).attr('class') || ''}`)) return;
      candidates.push({ index: candidates.length, pageUrl: page.url, src, alt, context: $(element).closest('figure').find('figcaption').first().text().trim().slice(0, 160) });
    });
    if (candidates.length >= 4) break;
  }
  if (!candidates.length) {
    result.altTextReview = { status: 'tested', reviewed: 0, message: 'No non-empty, non-decorative image alternatives were available for the sample.' };
    return result;
  }
  const images = [];
  for (const candidate of candidates) {
    try {
      const response = await getFollowingRedirects(candidate.src, {}, 3, { responseType: 'arraybuffer', maxContentLength: 1_000_000, timeout: 5000, retries: 0 });
      const mime = String(response.headers?.['content-type'] || '').split(';')[0].toLowerCase();
      if (response.status >= 200 && response.status < 300 && ['image/jpeg', 'image/png', 'image/webp'].includes(mime) && Buffer.isBuffer(response.data) && response.data.length <= 1_000_000) {
        images.push({ candidate, mime, data: response.data.toString('base64') });
      }
    } catch { /* Skip inaccessible or unsafe image assets. */ }
  }
  if (!images.length) {
    result.altTextReview = { status: 'not_tested', reviewed: 0, message: 'Images could not be safely fetched for sampled quality review.' };
    return result;
  }
  const content = [];
  for (const { candidate, mime, data } of images) {
    content.push({ type: 'text', text: `Image ${candidate.index}: alt=${JSON.stringify(candidate.alt)}; nearby caption=${JSON.stringify(candidate.context)}; file=${new URL(candidate.src).pathname.split('/').pop() || 'image'}` });
    content.push({ type: 'image', source: { type: 'base64', media_type: mime, data } });
  }
  content.push({ type: 'text', text: 'Review each image against its alt. Return JSON only with one item per supplied image, using the supplied image index.' });
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.anthropicApiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: cfg.anthropicModel || 'claude-haiku-4-5-20251001', max_tokens: 900, system: accessibilityAltReviewSystem, messages: [{ role: 'user', content }] }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`Claude API returned HTTP ${response.status}`);
    const body = await response.json();
    const text = (body.content || []).filter((part) => part.type === 'text').map((part) => part.text).join('\n').trim();
    const parsed = altReviewSchema.safeParse(JSON.parse(text));
    if (!parsed.success) throw new Error('Claude returned a response that did not match the expected review format.');
    for (const item of parsed.data.items) {
      const target = images.find(({ candidate }) => candidate.index === item.index)?.candidate;
      if (!target || item.rating === 'good') continue;
      result.findings.push({
        id: `alt-quality:${target.pageUrl}:${item.index}`, ruleId: 'alt-quality', severity: item.rating === 'misleading' ? 'major' : 'minor',
        pageUrl: target.pageUrl, elementSelector: `img[src*="${new URL(target.src).pathname.split('/').pop().replace(/["\\]/g, '')}"]`,
        title: item.rating === 'misleading' ? 'Image description may not match the image' : 'Image description may be too vague',
        message: item.explanation, evidence: { snippet: `<img alt=${JSON.stringify(target.alt)}>`, explanation: 'A sampled image and its alt text were reviewed by Claude. Confirm this suggestion with someone who knows the page context.', screenshotRef: null },
        fixSuggestion: { language: 'html', code: `<img src="${new URL(target.src).pathname.split('/').pop()}" alt="${item.suggestedAlt.replace(/["<>]/g, '')}">`, note: 'Use a concise description of the image’s purpose in this page. Check that the suggestion is accurate.' },
        profiles: ['screen_reader'], blockerTasks: [], workaround: null,
      });
    }
    result.altTextReview = { status: 'tested', reviewed: images.length, model: cfg.anthropicModel || 'claude-haiku-4-5-20251001', message: 'Sampled alt text was reviewed against the image. Verify suggestions with a person who knows the content.' };
  } catch (error) {
    result.altTextReview = { status: 'not_tested', reviewed: images.length, message: `Sampled image review could not run: ${String(error.message || error).slice(0, 180)}` };
  }
  return result;
}

export async function runAccessibilityBuddy({ rawUrl, task, profiles }) {
  const { url, host } = await validateURL(rawUrl);
  const selectedProfiles = [...new Set(profiles)].sort();
  const key = cacheKey(url, task, selectedProfiles);
  const cached = await AccessibilityCache.findOne({ key, expiresAt: { $gt: new Date() } }).select('result').lean();
  if (cached) return cacheSafeResult(cached.result);

  const policy = await robots(url);
  if (policy.parser?.isAllowed(url, cfg.ua) === false) {
    const error = new Error('The site’s robots.txt does not allow this audit crawler to access the requested page.');
    error.statusCode = 403;
    throw error;
  }
  // This is a page-level check. Crawling sitemap pages in parallel could make
  // an unrelated page finish first and appear as the result for the URL entered.
  const crawlResult = await crawl(url, host, [], policy, async () => {}, { maxPages: 1, timeout: 30000 });
  const targetPage = crawlResult.pages[0];
  if (!targetPage || targetPage.fetchStatus === 'http_error') {
    const status = targetPage?.statusCode;
    const error = new Error(status >= 400
      ? `The requested page returned HTTP ${status}, so it could not be checked. Confirm the page URL and that it is publicly accessible.`
      : 'The requested URL did not return a readable web page. Confirm the URL and try again.');
    error.statusCode = 422;
    throw error;
  }
  const pages = [targetPage];
  const lenses = await analyzeAccessibilityLens({ pages, profiles: selectedProfiles, task, includeRendered: true });
  const result = {
    ...lenses,
    requestedUrl: url,
    finalUrl: targetPage.url || url,
    mode: 'user',
    pageCount: 1,
    pagesAttempted: crawlResult.attemptedUrls,
    crawlErrors: crawlResult.errors.length,
    limitations: 'Automated check, not a guarantee. Some problems can only be found by people using the site. No major problems found in what we could test is not a claim of full accessibility.',
  };
  await addClaudeAltQuality(result, crawlResult.pages);
  result.verdicts = profileVerdicts(result.findings || [], selectedProfiles, task);
  const safeCache = cacheSafeResult(result);
  safeCache.fromCache = undefined;
  await AccessibilityCache.findOneAndUpdate(
    { key },
    { $set: { requestedUrl: url, task, profiles: selectedProfiles, result: safeCache, expiresAt: new Date(Date.now() + cfg.accessibilityCacheHours * 60 * 60 * 1000) } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  return result;
}
