"use client";

import { useEffect } from "react";

function isAssetLoadError(error) {
  const message = String(error?.message || "");
  return error?.name === "ChunkLoadError" ||
    /loading (?:css )?chunk .+ failed|failed to load (?:css )?chunk|failed to fetch dynamically imported module|importing a module script failed/i.test(message);
}

export default function RouteRecovery({ error, reset }) {
  useEffect(() => {
    // A deployment can leave an open tab requesting assets from an older build.
    // Reload at most once per URL per minute to avoid a refresh loop.
    if (!isAssetLoadError(error)) return;
    try {
      const key = "audit-studio:asset-reload:" + location.pathname + location.search;
      const previous = Number(sessionStorage.getItem(key) || 0);
      if (Date.now() - previous < 60000) return;
      sessionStorage.setItem(key, String(Date.now()));
      location.reload();
    } catch {
      // Manual recovery remains available if browser storage is disabled.
    }
  }, [error]);

  return <main style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "1.5rem", fontFamily: "system-ui, sans-serif", color: "#25312b" }}>
    <section aria-labelledby="route-error-title" style={{ maxWidth: "34rem", padding: "2rem", background: "#fff", border: "1px solid #d9e1d9", borderRadius: "1rem" }}>
      <h1 id="route-error-title" style={{ fontSize: "1.75rem", lineHeight: 1.2, marginTop: 0 }}>This page couldn’t load</h1>
      <p style={{ fontSize: "1rem", lineHeight: 1.6 }}>Please try again. If the problem continues, reload the page to get the latest version of Audit Studio.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: ".75rem" }}>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: ".65rem 1rem", borderRadius: ".5rem", border: "1px solid #536936", background: "#e2f2ad", color: "#25312b", fontWeight: 700 }}>Try again</button>
        <button type="button" onClick={() => location.reload()} style={{ minHeight: 44, padding: ".65rem 1rem", borderRadius: ".5rem", border: "1px solid #536936", background: "#fff", color: "#25312b", fontWeight: 700 }}>Reload page</button>
      </div>
    </section>
  </main>;
}
