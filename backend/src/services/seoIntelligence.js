import { get } from './http.js';
import { validateURL, sameHost } from './security.js';
import * as cheerio from 'cheerio';

const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const normalizeUrl = (value, base) => {
  try {
    const url = new URL(value, base);
    url.hash = '';
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/$/, '');
    return url.href;
  } catch { return null; }
};
const mapLimit = async (items, limit, fn) => {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }));
  return results;
};

async function traceLink(url) {
  const chain = [];
  const visited = new Set();
  let current = url;
  try {
    for (let hop = 0; hop <= 6; hop += 1) {
      const normalized = normalizeUrl(current, current);
      if (visited.has(normalized)) return { url, status: 'tested', finalUrl: current, redirectChain: chain, redirectLoop: true, httpStatus: null };
      visited.add(normalized);
      await validateURL(current);
      let response = await get(current, {}, { method: 'HEAD', timeout: 5000, retries: 0 });
      if ([405, 501].includes(response.status)) {
        response = await get(current, {}, { method: 'GET', responseType: 'stream', timeout: 5000, retries: 0 });
        response.data?.destroy?.();
      }
      if (!redirectStatuses.has(response.status)) {
        return { url, status: 'tested', httpStatus: response.status, finalUrl: current, redirectChain: chain, redirectLoop: false, contentType: response.headers?.['content-type'] || null };
      }
      const location = response.headers?.location;
      if (!location) return { url, status: 'tested', httpStatus: response.status, finalUrl: current, redirectChain: chain, redirectLoop: false, redirectError: 'Redirect response has no Location header.' };
      const next = new URL(location, current).href;
      chain.push({ url: current, status: response.status, location: next });
      current = next;
    }
    return { url, status: 'tested', httpStatus: null, finalUrl: current, redirectChain: chain, redirectLoop: false, redirectError: 'Redirect chain exceeded six hops.' };
  } catch (error) {
    return { url, status: 'not_tested', httpStatus: null, finalUrl: current, redirectChain: chain, redirectLoop: false, error: error.message };
  }
}

async function inspectSocialImage(imageUrl) {
  if (!imageUrl) return { status: 'not_tested', reason: 'No Open Graph image was declared.' };
  try { await validateURL(imageUrl); }
  catch { return { status: 'not_tested', reason: 'The image destination could not be safely validated.' }; }
  try {
    const visited = new Set();
    let current = imageUrl, response;
    for (let hop = 0; hop <= 5; hop += 1) {
      await validateURL(current);
      if (visited.has(current)) return { status: 'failed', reason: 'Image URL redirect loop detected.' };
      visited.add(current);
      response = await get(current, {}, { method: 'HEAD', maxContentLength: 1024 * 1024, timeout: 5000, retries: 0 });
      if (!redirectStatuses.has(response.status)) break;
      const location = response.headers?.location;
      if (!location) break;
      current = new URL(location, current).href;
    }
    const size = Number(response.headers?.['content-length'] || 0) || null;
    const image = String(response.headers?.['content-type'] || '').toLowerCase().startsWith('image/');
    const tooLarge = size != null && size > 5 * 1024 * 1024;
    const status = response.status >= 200 && response.status < 300 && image && !tooLarge ? 'tested' : 'failed';
    return {
      status,
      httpStatus: response.status,
      finalUrl: current,
      contentType: response.headers?.['content-type'] || null,
      bytes: size,
      tooLarge,
      isImage: image,
      previewUrl: status === 'tested' ? current : null,
      reason: response.status >= 400 ? `Image returned HTTP ${response.status}.` : !image ? 'The URL did not report an image content type.' : tooLarge ? 'Image is larger than the 5 MB audit guideline.' : null,
    };
  } catch (error) {
    return { status: 'failed', reason: 'The declared social-card image could not be retrieved.' };
  }
}

function contentSimilarity(pages) {
  const eligible = pages.filter((page) => page.fetchStatus === 'success' && page._analysisText?.length > 100);
  const profiles = eligible.map((page) => {
    const words = page._analysisText.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    const shingles = new Set();
    for (let i = 0; i < Math.min(words.length - 2, 4500); i += 1) shingles.add(words.slice(i, i + 3).join(' '));
    return { page, shingles };
  });
  const groups = [];
  const paired = new Set();
  for (let i = 0; i < profiles.length; i += 1) {
    for (let j = i + 1; j < profiles.length; j += 1) {
      const a = profiles[i], b = profiles[j];
      if (a.page.url === b.page.url) continue;
      // A canonicalized copy with identical content is already consolidated.
      const canonicalA = a.page.canonical && normalizeUrl(a.page.canonical, a.page.url);
      const canonicalB = b.page.canonical && normalizeUrl(b.page.canonical, b.page.url);
      if (canonicalA && canonicalA === canonicalB && a.page.contentHash && a.page.contentHash === b.page.contentHash) continue;
      const intersection = [...a.shingles].filter((shingle) => b.shingles.has(shingle)).length;
      const union = a.shingles.size + b.shingles.size - intersection;
      const similarity = union ? intersection / union : 0;
      const sameHash = a.page.contentHash && a.page.contentHash === b.page.contentHash;
      if (sameHash || similarity >= 0.82) {
        paired.add(a.page.url); paired.add(b.page.url);
        groups.push({ urls: [a.page.url, b.page.url], similarity: sameHash ? 1 : Math.round(similarity * 1000) / 1000, exact: Boolean(sameHash) });
      }
    }
  }
  return { status: eligible.length > 1 ? 'tested' : 'not_tested', pagesCompared: eligible.length, groups, pagesAffected: [...paired], algorithm: 'Normalized 3-word shingle Jaccard; 0.82 threshold', note: 'Similarity is a heuristic; shared navigation and boilerplate can inflate it.' };
}

const comparisonWords = (value) => String(value || '').toLowerCase().normalize('NFKD')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter((word) => word.length > 1);

function nameMismatch(schemaName, visibleName) {
  const schema = comparisonWords(schemaName);
  const visible = comparisonWords(visibleName);
  if (schema.length < 2 || visible.length < 2) return false;
  const visibleWords = new Set(visible);
  const overlap = schema.filter((word) => visibleWords.has(word)).length / schema.length;
  return overlap < 0.25;
}

function collectSchemaNodes(value, output = []) {
  if (Array.isArray(value)) value.forEach((item) => collectSchemaNodes(item, output));
  else if (value && typeof value === 'object') {
    const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
    for (const type of types) if (typeof type === 'string') output.push({ type: type.split('/').pop(), value });
    Object.values(value).forEach((child) => { if (child && typeof child === 'object') collectSchemaNodes(child, output); });
  }
  return output;
}

function contentConsistency(pages) {
  const findings = [];
  let pagesChecked = 0;
  let fieldsCompared = 0;
  const successful = pages.filter((page) => page.fetchStatus === 'success');
  for (const page of successful) {
    const nodes = (page.structuredData || []).flatMap((item) => item.parseError ? [] : collectSchemaNodes(item));
    if (!nodes.length) continue;
    pagesChecked += 1;
    for (const { type, value } of nodes) {
      if (type === 'Product' && typeof value.name === 'string' && value.name.trim()) {
        const visibleName = page.headings?.h1?.find(Boolean) || page.title || '';
        if (visibleName) {
          fieldsCompared += 1;
          if (nameMismatch(value.name, visibleName)) findings.push({
            type: 'product_name_mismatch', field: 'Product name', url: page.url,
            structuredValue: value.name.trim().slice(0, 240), visibleValue: visibleName.trim().slice(0, 240), schemaType: type,
          });
        }
      }
      if (type === 'Organization' && typeof value.name === 'string' && value.name.trim() && page.social?.ogSiteName) {
        fieldsCompared += 1;
        if (nameMismatch(value.name, page.social.ogSiteName)) findings.push({
          type: 'organization_name_mismatch', field: 'Organization name', url: page.url,
          structuredValue: value.name.trim().slice(0, 240), visibleValue: page.social.ogSiteName.trim().slice(0, 240),
          visibleSource: 'og:site_name', schemaType: type,
        });
      }
      if (type === 'Product') {
        const offers = Array.isArray(value.offers) ? value.offers : [value.offers];
        const amounts = [...String(page._analysisText || '').matchAll(/(?:\$|€|£|USD\s*|EUR\s*|GBP\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi)]
          .map((match) => Number(match[1].replace(/,/g, ''))).filter(Number.isFinite);
        for (const offer of offers) {
          const rawPrice = offer?.price ?? offer?.lowPrice;
          if (rawPrice == null || String(rawPrice).trim() === '' || !amounts.length) continue;
          fieldsCompared += 1;
          const structuredPrice = Number(String(rawPrice).replace(/,/g, ''));
          if (Number.isFinite(structuredPrice) && !amounts.some((amount) => Math.abs(amount - structuredPrice) < 0.005)) findings.push({
            type: 'product_price_mismatch', field: 'Product price', url: page.url,
            structuredValue: `${(Array.isArray(value.offers) ? value.offers.find((item) => item?.priceCurrency)?.priceCurrency : value.offers?.priceCurrency) || offer?.priceCurrency || ''} ${rawPrice}`.trim(),
            visibleValue: [...new Set(amounts)].slice(0, 8).join(', '), schemaType: type,
          });
        }
      }
    }
  }
  return {
    status: fieldsCompared ? 'tested' : 'not_tested', pagesChecked, fieldsCompared,
    findings: findings.slice(0, 100), truncated: findings.length > 100,
    note: 'Checks compare Product names with the page H1/title, Organization names with og:site_name, and Product offer prices with currency-marked amounts in extracted page text. A match is not proof that all page content is accurate.',
  };
}

export async function analyzeTechnicalSeo({ baseUrl, sitemapUrls = [], pages = [] }) {
  const success = pages.filter((page) => page.fetchStatus === 'success');
  const discovered = new Set(success.flatMap((page) => (page.internalLinks || []).map((link) => normalizeUrl(link.url || link, page.url)).filter(Boolean)));
  const allSitemapUrls = [...new Set(sitemapUrls.map((value) => normalizeUrl(value, baseUrl)).filter((value) => value && sameHost(value, new URL(baseUrl).hostname)))];
  const sitemap = allSitemapUrls.slice(0, 1000);
  const homeUrl = normalizeUrl(baseUrl, baseUrl);
  const orphanPages = sitemap.filter((url) => url !== homeUrl && !discovered.has(url));
  const linkMap = new Map();
  for (const page of success) for (const link of page.allLinks || []) {
    const url = normalizeUrl(link.url, page.url);
    if (url && !linkMap.has(url)) linkMap.set(url, { ...link, url, sourceUrl: page.url, external: !sameHost(url, new URL(baseUrl).hostname) });
  }
  const linkCandidates = [...linkMap.values()].slice(0, 180);
  const imageCheckCache = new Map();
  let imageProbes = 0;
  const cachedImageCheck = (url) => {
    if (!url) return inspectSocialImage(url);
    if (!imageCheckCache.has(url)) {
      if (imageProbes >= 80) imageCheckCache.set(url, Promise.resolve({ status: 'not_tested', reason: 'Image probe limit reached; page metadata is still shown.' }));
      else { imageProbes += 1; imageCheckCache.set(url, inspectSocialImage(url)); }
    }
    return imageCheckCache.get(url);
  };
  const [links, socialPages] = await Promise.all([
    mapLimit(linkCandidates, 10, traceLink),
    mapLimit(success, 8, async (page) => {
      const ogImageCheck = await cachedImageCheck(page.social?.ogImage);
      const twitterImageCheck = page.social?.twitterImage === page.social?.ogImage
        ? ogImageCheck
        : await cachedImageCheck(page.social?.twitterImage);
      return {
        url: page.url,
        title: page.social?.ogTitle || page.title || '',
        description: page.social?.ogDescription || page.metaDescription || '',
        serpTitle: page.title || '',
        serpDescription: page.metaDescription || '',
        image: page.social?.ogImage || null,
        siteName: page.social?.ogSiteName || new URL(page.url).hostname,
        ogTitle: page.social?.ogTitle || null,
        ogDescription: page.social?.ogDescription || null,
        twitterCard: page.social?.twitterCard || null,
        twitterTitle: page.social?.twitterTitle || null,
        twitterDescription: page.social?.twitterDescription || null,
        twitterImage: page.social?.twitterImage || null,
        imageCheck: ogImageCheck,
        twitterImageCheck,
      };
    }),
  ]);
  const brokenLinks = links.filter((link) => link.status === 'tested' && link.httpStatus >= 400);
  const redirectChains = links.filter((link) => link.status === 'tested' && (link.redirectLoop || link.redirectChain?.length > 1 || link.redirectError));
  const redirects = links.filter((link) => link.status === 'tested' && link.redirectChain?.length > 0);

  const crawledMap = new Map(success.map((page) => [normalizeUrl(page.url, baseUrl), page]));
  const hreflangFindings = [];
  for (const page of success) for (const alt of page.hreflang || []) {
    let validLanguage = alt.lang.toLowerCase() === 'x-default';
    try { if (!validLanguage) { new Intl.Locale(alt.lang); validLanguage = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(alt.lang); } } catch {}
    if (!validLanguage) hreflangFindings.push({ type: 'invalid_language', sourceUrl: page.url, ...alt });
    if (alt.lang.toLowerCase() === 'x-default') continue;
    const target = normalizeUrl(alt.href, page.url);
    if (!target) { hreflangFindings.push({ type: 'invalid_url', sourceUrl: page.url, ...alt }); continue; }
    const targetPage = crawledMap.get(target);
    if (targetPage) {
      const selfLanguage = (page.hreflang || []).find((item) => normalizeUrl(item.href, page.url) === normalizeUrl(page.url, page.url))?.lang;
      const reciprocal = (targetPage.hreflang || []).some((item) => (!selfLanguage || item.lang.toLowerCase() === selfLanguage.toLowerCase()) && normalizeUrl(item.href, targetPage.url) === normalizeUrl(page.url, page.url));
      if (!reciprocal) hreflangFindings.push({ type: 'missing_return_tag', sourceUrl: page.url, targetUrl: target, language: alt.lang });
    }
  }
  const hreflangPages = success.filter((page) => (page.hreflang || []).length > 0);
  const hreflangWithoutDefault = hreflangPages.filter((page) => !page.hreflang.some((item) => item.lang.toLowerCase() === 'x-default')).map((page) => page.url);
  const pagination = success.flatMap((page) => (page.pagination || []).map((item) => ({ sourceUrl: page.url, ...item })));
  const paginationFindings = [];
  for (const page of success) for (const link of page.pagination || []) {
    const target = crawledMap.get(normalizeUrl(link.href, page.url));
    if (!target) continue;
    const reverse = link.rel === 'next' ? 'prev' : 'next';
    if (!(target.pagination || []).some((item) => item.rel === reverse && normalizeUrl(item.href, target.url) === normalizeUrl(page.url, page.url))) paginationFindings.push({ type: 'missing_reciprocal_pagination', sourceUrl: page.url, targetUrl: link.href, relation: link.rel });
  }

  const security = {
    status: success.length ? 'tested' : 'not_tested',
    pagesChecked: success.length,
    headers: Object.fromEntries(['strict-transport-security', 'content-security-policy', 'x-content-type-options'].map((header) => [header, {
      present: success.filter((page) => page.securityHeaders?.[header]).length,
      missingUrls: success.filter((page) => (new URL(page.url).protocol === 'https:' || header !== 'strict-transport-security') && !page.securityHeaders?.[header]).map((page) => page.url),
      notApplicableUrls: header === 'strict-transport-security' ? success.filter((page) => new URL(page.url).protocol !== 'https:').map((page) => page.url) : [],
    }])),
    mixedContent: success.flatMap((page) => (page.mixedContent || []).map((asset) => ({ pageUrl: page.url, ...asset }))),
    certificateExpiries: success.filter((page) => page.certificate?.expiresAt).map((page) => ({ url: page.url, ...page.certificate })),
    certificatesNotInspected: success.filter((page) => new URL(page.url).protocol === 'https:' && !page.certificate?.expiresAt).map((page) => page.url),
  };
  const duplicateContent = contentSimilarity(success);
  const contentConsistencyResult = contentConsistency(success);
  const invalidCanonicalUrls = success.filter((page) => page.canonical && !normalizeUrl(page.canonical, page.url)).map((page) => page.url);
  const canonicalMismatches = success.flatMap((page) => {
    if (!page.canonical) return [];
    const canonical = normalizeUrl(page.canonical, page.url);
    const own = normalizeUrl(page.url, page.url);
    const canonicalHost = canonical ? new URL(canonical).hostname.replace(/^www\./, '') : '';
    const pageHost = new URL(page.url).hostname.replace(/^www\./, '');
    const target = canonical ? crawledMap.get(canonical) : null;
    const chained = target?.canonical && normalizeUrl(target.canonical, target.url) !== canonical;
    return canonical && (canonicalHost !== pageHost || chained) ? [{ url: page.url, canonical, canonicalHostMismatch: canonicalHost !== pageHost, canonicalChain: Boolean(chained), selfCanonical: canonical === own }] : [];
  });
  return {
    links: { status: linkCandidates.length ? 'tested' : 'not_tested', uniqueLinksFound: linkMap.size, linksChecked: links.length, limit: 180, truncated: linkMap.size > linkCandidates.length, brokenLinks, brokenInternal: brokenLinks.filter((link) => !link.external).length, brokenExternal: brokenLinks.filter((link) => link.external).length, redirectChains, redirects },
    sitemap: { status: sitemap.length ? 'tested' : 'not_tested', urls: sitemap.length, orphanPages, orphanCheckLimit: 1000, truncated: allSitemapUrls.length > sitemap.length },
    social: { status: success.length ? 'tested' : 'not_tested', pages: socialPages, imageProbeLimit: 80, imageProbeLimitReached: imageProbes >= 80, missingOpenGraphTitleUrls: socialPages.filter((page) => !page.ogTitle).map((page) => page.url), missingOpenGraphDescriptionUrls: socialPages.filter((page) => !page.ogDescription).map((page) => page.url), missingOpenGraphImageUrls: socialPages.filter((page) => !page.image).map((page) => page.url), missingTwitterCardUrls: socialPages.filter((page) => !page.twitterCard).map((page) => page.url), imageProblems: socialPages.flatMap((page) => [{ platform: 'Open Graph', url: page.url, image: page.image, ...page.imageCheck }, { platform: 'Twitter/X', url: page.url, image: page.twitterImage, ...page.twitterImageCheck }].filter((check) => check.image && check.status !== 'tested')) },
    international: { status: hreflangPages.length || pagination.length ? 'tested' : 'not_tested', pagesWithHreflang: hreflangPages.length, findings: hreflangFindings, unverifiedAlternates: [...new Set(hreflangPages.flatMap((page) => (page.hreflang || []).map((item) => normalizeUrl(item.href, page.url)).filter((target) => target && !crawledMap.has(target))))], pagesWithoutXDefault: hreflangWithoutDefault, pagination, paginationFindings },
    security,
    duplicateContent,
    contentConsistency: contentConsistencyResult,
    invalidCanonicalUrls,
    canonicalMismatches,
  };
}

export function technicalSeoIssues(report) {
  const issues = [];
  const add = (title, severity, description, urls, recommendation, evidence = {}) => {
    if (urls.length) issues.push({ category: 'technical', severity, title, description, affectedUrls: [...new Set(urls)], evidence: { count: urls.length, ...evidence }, recommendation });
  };
  const broken = report.links.brokenLinks;
  add('Broken links detected', 'high', 'Some linked URLs returned HTTP 4xx or 5xx responses.', broken.map((item) => item.sourceUrl), 'Correct the destination, remove the link, or restore the target page.', { examples: broken.slice(0, 20) });
  const loops = report.links.redirectChains;
  add('Redirect loops or long chains', 'medium', 'Some links loop or require multiple redirects before reaching a destination.', loops.map((item) => item.url), 'Update links to point directly to the final canonical destination and remove redirect loops.', { examples: loops.slice(0, 20) });
  add('Sitemap orphan pages', 'medium', 'Sitemap URLs were not linked from any crawled page.', report.sitemap.orphanPages, 'Add relevant internal links to these pages or remove obsolete URLs from the sitemap.', { urls: report.sitemap.orphanPages.slice(0, 50) });
  add('Missing social preview image', 'low', 'Pages are missing an Open Graph image for social sharing.', report.social.missingOpenGraphImageUrls, 'Add an absolute, crawlable og:image URL with a suitable social-card image.');
  add('Missing Open Graph title or description', 'low', 'Some pages are missing og:title or og:description metadata.', [...report.social.missingOpenGraphTitleUrls, ...report.social.missingOpenGraphDescriptionUrls], 'Add concise, page-specific Open Graph title and description tags.', { missingTitles: report.social.missingOpenGraphTitleUrls, missingDescriptions: report.social.missingOpenGraphDescriptionUrls });
  add('Missing Twitter card metadata', 'low', 'Some pages do not declare a Twitter/X card type.', report.social.missingTwitterCardUrls, 'Add twitter:card (for example, summary_large_image) and matching title, description, and image metadata.');
  const failedImages = report.social.imageProblems.filter((item) => item.status === 'failed');
  add('Social preview image problems', 'medium', 'Open Graph or X card images failed the availability, content type, or 5 MB size check.', failedImages.map((item) => item.url), 'Serve a public image response with an image content type and keep it below 5 MB.', { examples: failedImages.slice(0, 20) });
  add('Invalid or asymmetric hreflang annotations', 'medium', 'Language annotations contain invalid codes or are missing reciprocal return tags.', report.international.findings.map((item) => item.sourceUrl), 'Use valid BCP 47 language codes and ensure each alternate page returns matching hreflang links.', { examples: report.international.findings.slice(0, 30) });
  add('Hreflang groups missing x-default', 'low', 'Some pages with hreflang declarations do not include an x-default alternate.', report.international.pagesWithoutXDefault, 'Add an x-default URL for users whose language or region does not match a declared alternate.');
  for (const [header, details] of Object.entries(report.security.headers)) add(`Missing ${header}`, 'low', `The ${header} response header is missing on applicable pages.`, details.missingUrls, `Configure the ${header} response header at the server or CDN.`);
  add('Mixed content resources', 'high', 'HTTPS pages reference HTTP assets that browsers may block or load insecurely.', report.security.mixedContent.map((item) => item.pageUrl), 'Serve page assets over HTTPS and update all insecure resource references.', { examples: report.security.mixedContent.slice(0, 30) });
  const expiring = report.security.certificateExpiries.filter((item) => item.daysRemaining <= 30);
  add('TLS certificate expires soon', 'high', 'A page response presented a TLS certificate that expires within 30 days.', expiring.map((item) => item.url), 'Renew and install the certificate before its expiration date.', { certificates: expiring });
  add('Near-duplicate page content', 'medium', 'Crawled pages have highly similar main text or identical normalized content.', report.duplicateContent.pagesAffected, 'Consolidate overlapping pages, differentiate their main content, and use canonical URLs only when appropriate.', { groups: report.duplicateContent.groups.slice(0, 30) });
  add('Structured data differs from page content', 'medium', 'Some structured product or organization values conflict with the corresponding page heading, title, social site name, or extracted price text.', report.contentConsistency.findings.map((item) => item.url), 'Confirm which value is current, then align the JSON-LD with the published page and verify the updated page after crawling.', { examples: report.contentConsistency.findings.slice(0, 30) });
  add('Canonical host mismatch or chain', 'medium', 'Some pages point to a canonical on a different host or through another canonical target.', report.canonicalMismatches.map((item) => item.url), 'Verify canonical host changes and point directly to the preferred, indexable URL.', { examples: report.canonicalMismatches.slice(0, 30) });
  add('Invalid canonical URL', 'medium', 'Some canonical link values are not valid absolute or resolvable URLs.', report.invalidCanonicalUrls, 'Use a valid canonical URL that resolves to the preferred page.');
  add('Pagination links are not reciprocal', 'low', 'Some paginated pages do not link back with the matching rel=prev/next relationship.', report.international.paginationFindings.map((item) => item.sourceUrl), 'Keep rel=next and rel=prev annotations consistent between adjacent paginated pages.', { examples: report.international.paginationFindings.slice(0, 30) });
  return issues;
}
