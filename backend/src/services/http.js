import axios from "axios";
import { cfg } from "../config.js";
import { validateURL } from "./security.js";
export async function get(url, headers = {}) {
  await validateURL(url);
  let err;
  for (let i = 0; i < 2; i++) {
    try {
      return await axios.get(url, {
        timeout: cfg.timeout,
        maxRedirects: 0,
        maxContentLength: 5 * 1024 * 1024,
        headers: { "User-Agent": cfg.ua, ...headers },
        validateStatus: () => true,
      });
    } catch (e) {
      err = e;
      if (i < 1) await new Promise((r) => setTimeout(r, 300));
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

