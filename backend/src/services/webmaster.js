import axios from "axios";

function sameSite(target, property) {
  let targetHost;
  try { targetHost = new URL(target).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { throw new Error("The audited URL is invalid."); }
  if (String(property).startsWith("sc-domain:")) {
    const domain = property.slice("sc-domain:".length).toLowerCase().replace(/^www\./, "");
    return targetHost === domain || targetHost.endsWith(`.${domain}`);
  }
  try {
    const propertyHost = new URL(property).hostname.toLowerCase().replace(/^www\./, "");
    return targetHost === propertyHost || targetHost.endsWith(`.${propertyHost}`);
  } catch { return false; }
}

export async function inspectWithSearchConsole({ url, siteUrl, accessToken }) {
  if (!sameSite(url, siteUrl)) throw new Error("Choose a Search Console property that contains the audited website.");
  if (typeof accessToken !== "string" || accessToken.length < 20) throw new Error("Connect a Google Search Console account first.");
  const response = await axios.post("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    inspectionUrl: url, siteUrl, languageCode: "en-US",
  }, { timeout: 20000, headers: { Authorization: `Bearer ${accessToken}` } });
  const result = response.data?.inspectionResult || {};
  const rich = result.richResultsResult || {};
  return {
    status: "tested", source: "Google Search Console URL Inspection API",
    dataVersion: "Google indexed version (not a live test)", inspectedUrl: url, inspectedAt: new Date().toISOString(),
    indexStatus: {
      verdict: result.indexStatusResult?.verdict || null,
      coverageState: result.indexStatusResult?.coverageState || null,
      robotsTxtState: result.indexStatusResult?.robotsTxtState || null,
      indexingState: result.indexStatusResult?.indexingState || null,
      pageFetchState: result.indexStatusResult?.pageFetchState || null,
      lastCrawlTime: result.indexStatusResult?.lastCrawlTime || null,
      googleCanonical: result.indexStatusResult?.googleCanonical || null,
      userCanonical: result.indexStatusResult?.userCanonical || null,
      referringUrls: (result.indexStatusResult?.referringUrls || []).slice(0, 20),
    },
    richResults: {
      verdict: rich.verdict || null,
      detectedItems: (rich.detectedItems || []).map((item) => ({
        type: item.richResultType || null,
        items: (item.items || []).map((entry) => ({ name: entry.name || null, issues: entry.issues || [] })),
      })),
    },
  };
}

function bingDate(value) {
  if (typeof value !== "string") return value || null;
  const match = value.match(/^\/Date\((-?\d+)/);
  const parsed = match ? new Date(Number(match[1])) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

export async function inspectWithBing({ url, siteUrl, apiKey }) {
  if (String(siteUrl).startsWith("sc-domain:")) throw new Error("Bing requires its verified website URL, not Google's sc-domain property format.");
  if (!sameSite(url, siteUrl)) throw new Error("Choose the verified Bing Webmaster site that contains the audited URL.");
  if (typeof apiKey !== "string" || apiKey.trim().length < 20) throw new Error("Enter a Bing Webmaster API key.");
  const endpoint = "https://ssl.bing.com/webmaster/api.svc/json";
  const common = { siteUrl, apikey: apiKey.trim() };
  const [urlInfoResponse, crawlResponse, issuesResponse] = await Promise.all([
    axios.get(`${endpoint}/GetUrlInfo`, { timeout: 20000, params: { ...common, url } }),
    axios.get(`${endpoint}/GetCrawlStats`, { timeout: 20000, params: common }),
    axios.get(`${endpoint}/GetCrawlIssues`, { timeout: 20000, params: common }).catch(() => null),
  ]);
  const unwrap = (value) => value?.data?.d ?? value?.data ?? null;
  const urlInfo = unwrap(urlInfoResponse) || {};
  const rawIssues = unwrap(issuesResponse);
  const crawlStats = (unwrap(crawlResponse) || []).slice(-30).map((row) => ({
    date: bingDate(row.Date), crawledPages: row.CrawledPages ?? null, inIndex: row.InIndex ?? null,
    crawlErrors: row.CrawlErrors ?? null, blockedByRobotsTxt: row.BlockedByRobotsTxt ?? null,
    code2xx: row.Code2xx ?? null, code3xx: (row.Code301 || 0) + (row.Code302 || 0),
    code4xx: row.Code4xx ?? null, code5xx: row.Code5xx ?? null,
    dnsFailures: row.DnsFailures ?? null, connectionTimeouts: row.ConnectionTimeout ?? null,
    malware: row.ContainsMalware ?? null,
  }));
  return {
    status: "tested", source: "Bing Webmaster API", siteUrl, inspectedUrl: url, inspectedAt: new Date().toISOString(),
    page: {
      url: urlInfo.Url || url, isPage: urlInfo.IsPage ?? null, httpStatus: urlInfo.HttpStatus ?? null,
      lastCrawledDate: bingDate(urlInfo.LastCrawledDate), discoveryDate: bingDate(urlInfo.DiscoveryDate),
      inboundLinks: urlInfo.AnchorCount ?? null,
    },
    crawlStats, crawlIssues: (Array.isArray(rawIssues) ? rawIssues : []).slice(0, 50),
    note: "Bing data is available only for sites verified in the connected Bing Webmaster account.",
  };
}
