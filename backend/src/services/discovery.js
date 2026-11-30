import robotsParser from 'robots-parser';import {parseStringPromise} from 'xml2js';import {get} from './http.js';
import { validateURL } from './security.js';
export const BOTS=['OAI-SearchBot','GPTBot','Googlebot','Bingbot','Claude-SearchBot','ClaudeBot','PerplexityBot'];

export async function robots(base) {
  let url = new URL('/robots.txt', base).href;

  try {
    let r;

    // Follow redirects safely, validating every destination.
    for (let i = 0; i <= 5; i++) {
      await validateURL(url);

      r = await get(url);

      if ([301, 302, 303, 307, 308].includes(r.status)) {
        const location = r.headers?.location;

        if (!location || i === 5) {
          return {
            status: 'not_tested',
            httpStatus: r.status,
            error: 'Redirect could not be followed',
            parser: null,
            sitemaps: []
          };
        }

        url = new URL(location, url).href;
        continue;
      }

      if (r.status !== 200) {
        return {
          status: 'not_tested',
          httpStatus: r.status,
          error: `robots.txt returned HTTP ${r.status}`,
          parser: null,
          sitemaps: []
        };
      }

      const parser = robotsParser(url, r.data);

      const sitemaps = r.data
        .split(/\r?\n/)
        .filter(x => /^sitemap:/i.test(x))
        .map(x => x.replace(/^sitemap:/i, '').trim());

      return {
        status: 'tested',
        httpStatus: r.status,
        finalUrl: url,
        text: r.data.slice(0, 200000),
        parser,
        sitemaps
      };
    }
  } catch (e) {
    return {
      status: 'not_tested',
      error: e.message,
      parser: null,
      sitemaps: []
    };
  }
}
export async function sitemaps(base, declared = []) {
  const queue = [...new Set([
    ...declared,
    new URL('/sitemap.xml', base).href,
    new URL('/sitemap_index.xml', base).href
  ])];
  const seen = new Set();
  const records = [];
  const urls = [];
  const concurrency = 4;
  const maxSitemaps = 20;

  while (queue.length && seen.size < maxSitemaps) {
    const batch = [];
    while (queue.length && batch.length < concurrency && seen.size + batch.length < maxSitemaps) {
      const candidate = queue.shift();
      if (!candidate || seen.has(candidate)) continue;
      seen.add(candidate);
      batch.push(candidate);
    }
    if (!batch.length) continue;

    const results = await Promise.all(batch.map(async (sitemapUrl) => {
      try {
        await validateURL(sitemapUrl);
        const response = await get(sitemapUrl);
        if (response.status !== 200) return null;

        const parsed = await parseStringPromise(response.data, { explicitArray: false });
        const index = parsed.sitemapindex;
        const root = index || parsed.urlset;
        if (!root) return null;

        const list = root[index ? 'sitemap' : 'url'];
        const entries = list ? (Array.isArray(list) ? list : [list]) : [];
        return {
          record: {
            url: sitemapUrl,
            httpStatus: response.status,
            type: index ? 'index' : 'urlset',
            entries: entries.length
          },
          index,
          entries
        };
      } catch {
        return null;
      }
    }));

    for (const result of results) {
      if (!result) continue;
      records.push(result.record);
      for (const item of result.entries) {
        if (!item.loc) continue;
        if (result.index) {
          if (!seen.has(item.loc) && queue.length + seen.size < maxSitemaps * 2) {
            queue.push(item.loc);
          }
        } else {
          urls.push(item.loc);
        }
      }
    }
  }

  return { sitemaps: records, urls: [...new Set(urls)] };
}
export function botChecks(r,base){return BOTS.map(userAgent=>r.parser?{userAgent,status:'tested',allowed:r.parser.isAllowed(base,userAgent)!==false,evidence:'robots policy evaluated for homepage'}:{userAgent,status:'not_tested',allowed:null,evidence:'robots.txt unavailable'})}
