import axios from "axios";
import { cfg } from "../config.js";
import { validateURL } from "./security.js";

export async function pageSpeedPreview(url, strategy = "mobile") {
  if (!cfg.psi) return { previewImage: null };
  const safeUrl = (await validateURL(url)).url;
  const params = new URLSearchParams({ url: safeUrl, strategy: strategy === "desktop" ? "desktop" : "mobile", key: cfg.psi });
  params.append("category", "performance");
  const response = await axios.get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed", { timeout: 90000, params });
  const image = response.data?.lighthouseResult?.audits?.["final-screenshot"]?.details?.data;
  return { previewImage: typeof image === "string" && image.startsWith("data:image/") && image.length <= 1_500_000 ? image : null };
}

export async function pageSpeed(url, strategy) {
  if (!cfg.psi) {
    return {
      status: "not_tested",
      strategy,
      reason: "PAGESPEED_API_KEY is not configured",
    };
  }

  try {
    // Use URLSearchParams so Axios sends repeated `category` parameters,
    // exactly as required by the PageSpeed Insights API (not category[]).
    const params = new URLSearchParams();
    params.append("url", url);
    params.append("strategy", String(strategy || "mobile").toLowerCase());
    params.append("key", cfg.psi);
    ["performance", "accessibility", "best-practices", "seo"].forEach((category) => {
      params.append("category", category);
    });

    const r = await axios.get(
      "https://www.googleapis.com/pagespeedonline/v5/runPagespeed",
      { timeout: 90000, params },
    );

    const lighthouse = r.data.lighthouseResult || {};
    const cats = lighthouse.categories || {};
    // Normalize category names so the dashboard always receives the same keys.
    const categoryKeys = ["performance", "accessibility", "best-practices", "seo"];
    const normalizedScores = Object.fromEntries(categoryKeys.map((key) => {
      const category = cats[key];
      return [key, category?.score == null ? null : Math.round(category.score * 100)];
    }));
    const audits = lighthouse.audits || {};
    const summarizeExperience = (experience) => {
      if (!experience?.metrics) return null;
      return {
        id: experience.id || null,
        overallCategory: experience.overall_category || null,
        metrics: Object.fromEntries(Object.entries(experience.metrics).map(([id, metric]) => [id, {
          percentile: metric.percentile ?? null,
          category: metric.category || null,
          distributions: (metric.distributions || []).map((range) => ({
            min: range.min ?? null,
            max: range.max ?? null,
            proportion: range.proportion ?? null,
          })),
        }])),
      };
    };
    const categoryDetails = Object.fromEntries(
      Object.entries(cats).map(([key, value]) => [
        key,
        {
          score: value.score == null ? null : Math.round(value.score * 100),
          title: value.title || key,
          description: value.description || "",
          auditRefs: (value.auditRefs || []).map((ref) => ({
            id: ref.id,
            weight: ref.weight ?? 0,
            group: ref.group || null,
            title: audits[ref.id]?.title || ref.id,
            description: audits[ref.id]?.description || "",
            displayValue: audits[ref.id]?.displayValue || null,
            score: audits[ref.id]?.score == null ? null : Math.round(audits[ref.id].score * 100),
            scoreDisplayMode: audits[ref.id]?.scoreDisplayMode || null,
          })),
        },
      ]),
    );

    const metrics = {};
    for (const id of [
      "first-contentful-paint",
      "largest-contentful-paint",
      "speed-index",
      "total-blocking-time",
      "cumulative-layout-shift",
      "interaction-to-next-paint",
      "server-response-time",
    ]) {
      const item = audits[id];
      metrics[id] = {
        id,
        title: item?.title || id,
        description: item?.description || "",
        displayValue: item?.displayValue ?? null,
        numericValue: item?.numericValue ?? null,
        score: item?.score == null ? null : Math.round(item.score * 100),
        scoreDisplayMode: item?.scoreDisplayMode || null,
      };
    }

    const opportunities = Object.entries(audits)
      .filter(([, item]) =>
        item &&
        item.details?.type === "opportunity" &&
        item.score != null &&
        item.score < 0.9
      )
      .map(([id, item]) => ({
        id,
        title: item.title || id,
        description: item.description || "",
        displayValue: item.displayValue || null,
        score: item.score == null ? null : Math.round(item.score * 100),
        savingsMs: item.details?.overallSavingsMs ?? null,
        savingsBytes: item.details?.overallSavingsBytes ?? null,
        items: (item.details?.items || []).slice(0, 5).map((entry) => ({
          url: entry.url || entry.entity?.url || null,
          label: entry.label || entry.node?.snippet || null,
          totalBytes: entry.totalBytes ?? null,
          wastedBytes: entry.wastedBytes ?? null,
          wastedMs: entry.wastedMs ?? null,
        })),
      }))
      .sort((a, b) => (b.savingsMs || 0) - (a.savingsMs || 0))
      .slice(0, 15);

    const diagnostics = Object.entries(audits)
      .filter(([, item]) =>
        item &&
        item.score != null &&
        item.score < 1 &&
        !item.details?.type?.includes("opportunity") &&
        item.scoreDisplayMode !== "notApplicable" &&
        item.scoreDisplayMode !== "informative"
      )
      .map(([id, item]) => ({
        id,
        title: item.title || id,
        description: item.description || "",
        displayValue: item.displayValue || null,
        score: Math.round(item.score * 100),
        scoreDisplayMode: item.scoreDisplayMode || null,
      }))
      .slice(0, 30);

    return {
      status: "tested",
      strategy,
      requestedUrl: url,
      finalUrl: lighthouse.finalDisplayedUrl || url,
      fetchTime: r.data.analysisUTCTimestamp || null,
      lighthouseVersion: lighthouse.lighthouseVersion || null,
      userAgent: lighthouse.userAgent || null,
      scores: normalizedScores,
      // Keep only a small Lighthouse-rendered page thumbnail; omit large data URIs
      // so stored audits and API responses remain bounded.
      previewImage: typeof audits["final-screenshot"]?.details?.data === "string" && audits["final-screenshot"].details.data.length <= 500_000
        ? audits["final-screenshot"].details.data
        : null,
      fieldExperience: {
        url: summarizeExperience(r.data.loadingExperience),
        origin: summarizeExperience(r.data.originLoadingExperience),
      },
      categories: categoryDetails,
      metrics,
      opportunities,
      diagnostics,
    };
  } catch (e) {
    return {
      status: "not_tested",
      strategy,
      error: e.response?.data?.error?.message || e.message,
    };
  }
}

const cruxMetricIds = {
  largest_contentful_paint: "Largest Contentful Paint",
  interaction_to_next_paint: "Interaction to Next Paint",
  cumulative_layout_shift: "Cumulative Layout Shift",
  first_contentful_paint: "First Contentful Paint",
  experimental_time_to_first_byte: "Time to First Byte",
};

const cruxMetricKeys = Object.keys(cruxMetricIds);

function cruxPeriodDate(value) {
  if (!value?.year || !value?.month || !value?.day) return null;
  return `${String(value.year).padStart(4, "0")}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
}

async function chromeUxHistory(target, apiKey) {
  try {
    const response = await axios.post(
      "https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord",
      { ...target, metrics: cruxMetricKeys, collectionPeriodCount: 26 },
      { timeout: 20000, params: { key: apiKey } },
    );
    const record = response.data?.record;
    const collectionPeriods = record?.collectionPeriods || [];
    if (!collectionPeriods.length) return { status: "not_available", reason: "Google returned no historical CrUX collection periods." };
    const metrics = Object.fromEntries(Object.entries(record.metrics || {}).map(([id, metric]) => [id, {
      id,
      label: cruxMetricIds[id] || id.replaceAll("_", " "),
      p75s: (metric.percentilesTimeseries?.p75s || []).map((value) => value == null || !Number.isFinite(Number(value)) ? null : Number(value)),
    }]));
    return {
      status: "tested",
      source: Object.hasOwn(target, "url") ? "url" : "origin",
      collectionPeriods: collectionPeriods.map((period) => ({ startDate: cruxPeriodDate(period.firstDate), endDate: cruxPeriodDate(period.lastDate) })),
      metrics,
      attribution: "Chrome UX Report historical field data. Each point is a 28-day rolling window, updated weekly; adjacent windows overlap.",
    };
  } catch (error) {
    return { status: "not_available", reason: error.response?.data?.error?.message || error.message || "Historical CrUX data could not be retrieved." };
  }
}

export async function chromeUxReport(url) {
  if (!cfg.crux) return { status: "not_tested", reason: "CRUX_API_KEY is not configured" };
  const origin = new URL(url).origin;
  const endpoint = "https://chromeuxreport.googleapis.com/v1/records:queryRecord";
  let data;
  let source = "url";
  try {
    const response = await axios.post(endpoint, { url }, { timeout: 15000, params: { key: cfg.crux } });
    data = response.data;
    if (!data.record) throw Error("No URL-level CrUX data is available.");
  } catch (urlError) {
    try {
      const response = await axios.post(endpoint, { origin }, { timeout: 15000, params: { key: cfg.crux } });
      data = response.data;
      if (!data.record) throw Error("No URL or origin CrUX data is available for this site.");
      source = "origin";
    } catch (originError) {
      return { status: "not_available", reason: originError.response?.data?.error?.message || urlError.response?.data?.error?.message || originError.message };
    }
  }
  const record = data.record || {};
  const metrics = Object.fromEntries(Object.entries(record.metrics || {}).map(([id, metric]) => {
    const p75 = metric.percentiles?.p75 ?? null;
    const good = p75 == null ? null : id === "cumulative_layout_shift" ? p75 <= 0.1 : id === "interaction_to_next_paint" ? p75 <= 200_000 : id === "largest_contentful_paint" ? p75 <= 2_500_000 : id === "first_contentful_paint" ? p75 <= 1_800_000 : id === "experimental_time_to_first_byte" ? p75 <= 800_000 : null;
    return [id, { id, label: cruxMetricIds[id] || id.replaceAll("_", " "), p75, good, histogram: (metric.histogram || []).map((bin) => ({ start: bin.start ?? null, end: bin.end ?? null, density: bin.density ?? 0 })) }];
  }));
  const historyTarget = source === "url" ? { url } : { origin };
  let history = await chromeUxHistory(historyTarget, cfg.crux);
  if (history.status !== "tested" && source === "url") {
    const originHistory = await chromeUxHistory({ origin }, cfg.crux);
    if (originHistory.status === "tested") history = originHistory;
  }
  return { status: "tested", source, requestedUrl: url, effectiveUrl: record.key?.url || null, effectiveOrigin: record.key?.origin || origin, collectionPeriod: data.collectionPeriod || null, metrics, history, attribution: "Chrome UX Report field data from real Chrome users; values are 75th-percentile measurements over the collection period." };
}

export async function brandMentions(host) {
  if (!cfg.searchUrl || !cfg.searchKey) {
    return {
      status: "not_tested",
      reason: "Search provider not configured",
    };
  }

  try {
    const response = await axios.post(
      cfg.searchUrl,
      {
        query: `"${host}" -site:${host}`,
        search_depth: "basic",
        topic: "general",
        max_results: 10,
        include_answer: false,
        include_raw_content: false,
      },
      {
        timeout: 20000,
        headers: {
          Authorization: `Bearer ${cfg.searchKey}`,
          "Content-Type": "application/json",
        },
      }
    );

    const results = (response.data.results || []).map((item) => ({
      title: item.title || "",
      url: item.url || "",
      snippet: item.content || "",
      score: item.score ?? null,
    }));

    return {
      status: "tested",
      provider: "tavily",
      query: `"${host}" -site:${host}`,
      totalResults: results.length,
      results,
    };
  } catch (error) {
    return {
      status: "not_tested",
      provider: "tavily",
      error:
        error.response?.data?.detail ||
        error.response?.data?.message ||
        error.response?.data?.error ||
        error.message,
    };
  }
}

