import axios from "axios";
import { cfg } from "../config.js";
import { validateURL } from "./security.js";
export async function get(url, headers = {}, options = {}) {
  await validateURL(url);
  let err;
  const attempts = options.retries == null ? 2 : Math.max(1, options.retries + 1);
  for (let i = 0; i < attempts; i++) {
    try {
      return await axios.request({
        url,
        method: options.method || 'GET',
        responseType: options.responseType,
        timeout: options.timeout ?? cfg.timeout,
        maxRedirects: 0,
        maxContentLength: options.maxContentLength ?? 5 * 1024 * 1024,
        headers: { "User-Agent": cfg.ua, ...headers },
        validateStatus: () => true,
      });
    } catch (e) {
      err = e;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw err;
}


export async function getFollowingRedirects(url, headers = {}, maxRedirects = 5) {
  let currentUrl = url;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    await validateURL(currentUrl);

    const response = await get(currentUrl, headers);

    const redirectStatuses = [301, 302, 303, 307, 308];

    if (!redirectStatuses.includes(response.status)) {
      return {
        ...response,
        finalUrl: currentUrl,
        redirectCount: hop
      };
    }

    const location = response.headers?.location;

    if (!location) {
      return {
        ...response,
        finalUrl: currentUrl,
        redirectCount: hop
      };
    }

    if (hop === maxRedirects) {
      throw new Error('Too many redirects');
    }

    currentUrl = new URL(location, currentUrl).href;

    // Validate every redirect destination to prevent SSRF.
    await validateURL(currentUrl);
  }

  throw new Error('Redirect handling failed');
}

