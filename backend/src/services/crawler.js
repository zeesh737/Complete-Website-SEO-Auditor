import * as cheerio from 'cheerio';
import { cfg } from '../config.js';
import { getFollowingRedirects } from './http.js';
import { sameHost } from './security.js';
import { createHash } from 'node:crypto';

export function extract(url, response) {
  const sourceHtml = typeof response.data === 'string' ? response.data : '';
  const $ = cheerio.load(sourceHtml);
  const title = $('title').first().text().trim() || null;
  const images = $('img').slice(0, 200).map((_, element) => {
    let src = $(element).attr('src') || $(element).attr('data-src') || '';
    try { src = src ? new URL(src, url).href : ''; } catch {}
    return {
      src,
      alt: $(element).attr('alt') ?? null,
      hasAlt: $(element).attr('alt') !== undefined,
      hasDescriptiveAlt: Boolean(($(element).attr('alt') || '').trim())
    };
  }).get();

  const links = $('a[href]').map((_, element) => {
    try {
      const target = new URL($(element).attr('href'), url);
      target.hash = '';
      if (!['http:', 'https:'].includes(target.protocol)) return null;
      const value = { url: target.href, anchor: $(element).text().trim().slice(0, 300), rel: $(element).attr('rel') || null };
      return { ...value, internal: sameHost(target.href, new URL(url).hostname) };
    } catch { return null; }
  }).get().filter(Boolean);

  const structuredData = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    try { structuredData.push(JSON.parse($(element).text())); }
    catch {
      structuredData.push({
        parseError: true,
        rawExcerpt: $(element).text().slice(0, 500)
      });
    }
  });

  const headings = {};
  for (let i = 1; i <= 6; i++) {
    headings[`h${i}`] = $(`h${i}`).slice(0, 30)
      .map((_, element) => $(element).text().trim()).get();
  }

  const getMeta = (...keys) => {
    for (const key of keys) {
      const value = $(`meta[property="${key}" i],meta[name="${key}" i]`).first().attr('content')?.trim();
      if (value) return value;
    }
    return null;
  };
  const social = {
    ogTitle: getMeta('og:title'),
    ogDescription: getMeta('og:description'),
    ogImage: null,
    ogSiteName: getMeta('og:site_name'),
    twitterCard: getMeta('twitter:card'),
    twitterTitle: getMeta('twitter:title'),
    twitterDescription: getMeta('twitter:description'),
    twitterImage: null,
  };
  for (const [key, attrs] of Object.entries({ ogImage: ['property', 'og:image'], twitterImage: ['name', 'twitter:image'] })) {
    const value = $(`meta[${attrs[0]}="${attrs[1]}" i]`).first().attr('content')?.trim();
    if (value) { try { social[key] = new URL(value, url).href; } catch {} }
  }
  const hreflang = $('link[rel~="alternate"][hreflang]').map((_, element) => {
    const href = $(element).attr('href'), lang = $(element).attr('hreflang')?.trim();
    if (!href || !lang) return null;
    try { return { lang, href: new URL(href, url).href }; } catch { return { lang, href }; }
  }).get().filter(Boolean);
  const pagination = $('link[rel~="next"],link[rel~="prev"]').map((_, element) => {
    const rel = $(element).attr('rel')?.toLowerCase().split(/\s+/).find((value) => ['next', 'prev'].includes(value));
    const href = $(element).attr('href');
    if (!rel || !href) return null;
    try { return { rel, href: new URL(href, url).href }; } catch { return { rel, href }; }
  }).get().filter(Boolean);
  const mixedContent = [];
  if (new URL(url).protocol === 'https:') {
    $('[src],[srcset],[poster]').each((_, element) => {
      const tag = element.tagName.toLowerCase();
      for (const attr of ['src', 'srcset', 'poster']) {
        const raw = $(element).attr(attr);
        if (!raw) continue;
        for (const candidate of raw.split(',').map((item) => item.trim().split(/\s+/)[0])) {
          try { if (new URL(candidate, url).protocol === 'http:') mixedContent.push({ tag, attribute: attr, url: new URL(candidate, url).href }); } catch {}
        }
      }
    });
    $('link[href]').each((_, element) => {
      const href = $(element).attr('href');
      try { if (new URL(href, url).protocol === 'http:') mixedContent.push({ tag: 'link', attribute: 'href', url: new URL(href, url).href }); } catch {}
    });
  }
  const mainText = ($('main').first().text() || $('article').first().text() || $('body').text()).replace(/\s+/g, ' ').trim();
  const normalizedContent = mainText.toLowerCase().replace(/\s+/g, ' ').trim();
  const peer = response.request?.res?.socket || response.request?.socket;
  let certificate = null;
  if (new URL(url).protocol === 'https:') {
    try {
      const cert = peer?.getPeerCertificate?.();
      const expiresAt = cert?.valid_to ? new Date(cert.valid_to) : null;
      if (expiresAt && !Number.isNaN(expiresAt.valueOf())) certificate = { expiresAt: expiresAt.toISOString(), daysRemaining: Math.ceil((expiresAt.valueOf() - Date.now()) / 86400000) };
    } catch {}
  }
  const headers = response.headers || {};
  const headerSnapshot = Object.fromEntries([
    'content-type', 'content-language', 'strict-transport-security',
    'content-security-policy', 'x-content-type-options', 'permissions-policy',
    'referrer-policy', 'x-frame-options',
  ].filter((name) => headers[name]).map((name) => [name, String(headers[name]).slice(0, 2000)]));
  const securityHeaders = Object.fromEntries(['strict-transport-security', 'content-security-policy', 'x-content-type-options'].map((name) => [name, headers[name] || null]));

  return {
    url,
    elementEvidence: [
      ...$('img').filter((_, el) => $(el).attr('alt') === undefined).slice(0, 5).map((_, el) => ({ type: 'Image without alt attribute', html: $.html(el).slice(0, 600) })).get(),
      ...$('h1').slice(0, 3).map((_, el) => ({ type: 'Primary heading', html: $.html(el).slice(0, 600) })).get(),
      ...$('title, meta[name="description"], link[rel~="canonical"], meta[name="robots"]').slice(0, 6).map((_, el) => ({ type: 'Document metadata', html: $.html(el).slice(0, 600) })).get()
    ],
    statusCode: response.status,
    title,
    metaDescription: $('meta[name="description"]').attr('content') || null,
    canonical: $('link[rel~="canonical"]').first().attr('href') || null,
    social,
    hreflang,
    pagination,
    securityHeaders,
    headerSnapshot,
    mixedContent,
    certificate,
    robotsMeta: $('meta[name="robots"]').attr('content') || null,
    headings,
    images,
    internalLinks: links.filter((link) => link.internal).slice(0, 500),
    allLinks: links.slice(0, 1000),
    structuredData,
    wordCount: mainText.split(/\s+/).filter(Boolean).length,
    _analysisText: mainText.slice(0, 50000),
    sourceHtml,
    contentHash: createHash('sha256').update(normalizedContent).digest('hex'),
    fetchStatus: 'success',
    errors: []
  };
}

const sleep = (ms) => ms > 0
  ? new Promise(resolve => setTimeout(resolve, ms))
  : Promise.resolve();

export async function crawl(base, host, seed, robot, onProgress = async () => {}, options = {}) {
  const normalizeCrawlUrl = (value) => {
    try {
      const parsed = new URL(value, base);
      parsed.hash = '';
      if (sameHost(parsed.href, host)) parsed.hostname = host;
      return parsed.href;
    } catch { return null; }
  };
  const queue = [...new Set([base, ...seed].map(normalizeCrawlUrl).filter(Boolean))];
  const queued = new Set(queue);
  const seen = new Set();
  const resolved = new Set();
  const pages = [];
  const errors = [];
  const active = new Set();
  const concurrency = cfg.crawlConcurrency;
  const maxPages = Math.max(1, Math.min(10, Number(options.maxPages) || cfg.maxPages));
  const timeout = Math.min(30000, Math.max(1000, Number(options.timeout) || cfg.timeout));
  let completed = 0;

  const processUrl = async (url) => {
    if (!sameHost(url, host)) return [];
    let parsed;
    try { parsed = new URL(url); } catch { return []; }
    if (!['http:', 'https:'].includes(parsed.protocol)) return [];

    if (robot.parser && robot.parser.isAllowed(url, cfg.ua) === false) {
      errors.push({ url, status: 'blocked_by_robots' });
      return [];
    }

    try {
      const response = await getFollowingRedirects(url, {}, 5, { timeout, retries: 0 });
      const finalUrl = response.finalUrl || url;
      if (!sameHost(finalUrl, host)) {
        errors.push({ url, status: 'redirected_outside_site', finalUrl });
        return [];
      }
      const contentType = response.headers?.['content-type'] || '';
      if (response.status >= 200 && response.status < 300 &&
          (contentType.includes('text/html') || !contentType)) {
        const resolvedUrl = new URL(finalUrl);
        resolvedUrl.hash = '';
        if (resolved.has(resolvedUrl.href)) return [];
        resolved.add(resolvedUrl.href);
        const page = extract(resolvedUrl.href, response);
        pages.push(page);
        return page.internalLinks.map(link => normalizeCrawlUrl(link.url)).filter(Boolean);
      }

      errors.push({ url, status: 'http_or_non_html', httpStatus: response.status });
      pages.push({
        url,
        statusCode: response.status,
        fetchStatus: 'http_error',
        errors: ['Non-HTML or unsuccessful HTTP response'],
        headings: {},
        images: [],
        internalLinks: [],
        structuredData: [],
        wordCount: 0
      });
    } catch (error) {
      errors.push({ url, status: 'fetch_failed', error: error.message });
    }
    return [];
  };

  while ((queue.length || active.size) && seen.size < maxPages) {
    while (queue.length && active.size < concurrency && seen.size < maxPages) {
      const url = queue.shift();
      if (seen.has(url) || !sameHost(url, host)) continue;
      seen.add(url);
      const task = (async () => {
        try {
          const discovered = await processUrl(url);
          for (const next of discovered) {
            if (!queued.has(next) && !seen.has(next) &&
                sameHost(next, host) &&
                queue.length + seen.size < cfg.maxPages * 5) {
              queued.add(next);
              queue.push(next);
            }
          }
        } finally {
          completed++;
          await onProgress({
            pagesFetched: pages.length,
            pagesAttempted: seen.size,
            errors: errors.length,
            queued: queue.length,
            maxPages
          });
          await sleep(cfg.delay);
        }
      })();
      active.add(task);
      task.then(() => active.delete(task), () => active.delete(task));
    }

    if (active.size) {
      // Wait for at least one active request to finish before filling the pool again.
      await Promise.race(active);
    }
  }

  return {
    pages,
    errors,
    attemptedUrls: seen.size,
    crawlCap: maxPages,
    concurrency,
    coverage: {
      pagesFetched: pages.length,
      attempted: seen.size,
      queuedRemaining: queue.length,
      capReached: seen.size >= maxPages
    }
  };
}
