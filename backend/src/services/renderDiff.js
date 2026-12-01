import { cfg } from "../config.js";
import { validateURL } from "./security.js";

export async function compareRenderedPage(url, rawPage) {
  if (!cfg.accessibilityBrowserWsEndpoint) {
    return { status: "not_tested", reason: "A remote Playwright browser endpoint is not configured." };
  }
  let endpoint;
  try {
    endpoint = new URL(cfg.accessibilityBrowserWsEndpoint);
  } catch {
    return { status: "not_tested", reason: "The browser endpoint must be a complete ws:// or wss:// URL." };
  }
  if (!["ws:", "wss:"].includes(endpoint.protocol) || !endpoint.hostname) {
    return { status: "not_tested", reason: "The browser endpoint must be a complete ws:// or wss:// URL." };
  }

  let browser;
  let context;
  try {
    await validateURL(url);
    const { chromium } = await import("playwright-core");
    browser = await chromium.connect(cfg.accessibilityBrowserWsEndpoint, { timeout: 20000 });
    context = await browser.newContext({ viewport: { width: 1365, height: 900 }, serviceWorkers: "block" });
    let requestCount = 0;
    await context.route("**/*", async (route) => {
      const requestUrl = route.request().url();
      requestCount++;
      if (requestCount > 160) return route.abort();
      if (/^(data|blob|about):/i.test(requestUrl)) return route.continue();
      try {
        const parsed = new URL(requestUrl);
        if (!["http:", "https:"].includes(parsed.protocol)) return route.abort();
        await validateURL(requestUrl);
        return route.continue();
      } catch {
        return route.abort();
      }
    });
    if (typeof context.routeWebSocket === "function") {
      await context.routeWebSocket("**/*", (socket) => socket.close({ code: 1008, reason: "WebSocket blocked by audit safety policy" }));
    }
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (!response) throw new Error("The browser could not load the page.");
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    const rendered = await page.evaluate(() => {
      const text = (document.body?.innerText || "").replace(/\s+/g, " ").trim();
      const links = [...document.querySelectorAll("a[href]")].map((link) => link.href);
      return { text: text.slice(0, 100000), links };
    });
    const rawWordCount = Number(rawPage?.wordCount) || 0;
    const renderedWordCount = rendered.text ? rendered.text.split(/\s+/).filter(Boolean).length : 0;
    const host = new URL(page.url()).hostname.toLowerCase();
    const rawLinkCount = (rawPage?.internalLinks || []).length;
    const renderedLinkCount = [...new Set(rendered.links.filter((href) => {
      try { return new URL(href).hostname.toLowerCase() === host; } catch { return false; }
    }))].length;
    const wordDifference = renderedWordCount - rawWordCount;
    const linkDifference = renderedLinkCount - rawLinkCount;
    const rawToRenderedPercent = renderedWordCount ? Math.round(rawWordCount / renderedWordCount * 100) : null;
    const heavilyClientRendered = (rawWordCount < 100 && renderedWordCount >= 200) || (wordDifference >= 100 && rawToRenderedPercent != null && rawToRenderedPercent < 70);
    return {
      status: "tested",
      url: page.url(),
      rawHtml: { wordCount: rawWordCount, internalLinkCount: rawLinkCount },
      renderedDom: { wordCount: renderedWordCount, internalLinkCount: renderedLinkCount },
      differences: { wordCount: wordDifference, internalLinks: linkDifference, rawWordsAsPercentOfRendered: rawToRenderedPercent },
      heavilyClientRendered,
      requestLimit: 160,
      note: "Counts are estimates: raw HTML is compared with visible browser text after rendering. This does not directly measure how any particular AI crawler indexes the page.",
    };
  } catch {
    return { status: "not_tested", reason: "The rendered browser comparison could not run. Check the configured browser endpoint and backend logs." };
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}
