import { ImageResponse } from "next/og";

export const runtime = "nodejs";

export function GET(request) {
  const section = new URL(request.url).searchParams.get("section");
  const compare = section === "compare";
  const title = compare ? "Compare websites" : "Be discoverable. Be accessible.";
  const subtitle = compare ? "Benchmark SEO, AI visibility and performance side by side." : "Website SEO, AI visibility and accessibility audits.";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "linear-gradient(125deg, #181b24 0%, #252537 65%, #33304a 100%)", color: "#f7f7f2", padding: "54px 66px", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 15 }}>
        <div style={{ display: "flex", width: 54, height: 54, borderRadius: 13, border: "2px solid #a4bc56", background: "#2b3030", color: "#d5ff59", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 800 }}>Z</div>
        <div style={{ display: "flex", fontSize: 22, fontWeight: 700, letterSpacing: 3 }}>AUDIT STUDIO</div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", gap: 34 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 675, gap: 20 }}>
          <div style={{ display: "flex", color: "#d5ff59", fontSize: 17, fontWeight: 700, letterSpacing: 2 }}>{compare ? "WEBSITE BENCHMARKING" : "WEBSITE AUDIT WORKSPACE"}</div>
          <div style={{ display: "flex", fontSize: 69, fontWeight: 800, lineHeight: 1.05 }}>{title}</div>
          <div style={{ display: "flex", fontSize: 25, color: "#d0d1dc", lineHeight: 1.35 }}>{subtitle}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 330, padding: 25, background: "#f4f3ef", borderRadius: 20, gap: 19, color: "#252a32" }}>
          <div style={{ display: "flex", fontSize: 15, letterSpacing: 2, color: "#535968", fontWeight: 700 }}>{compare ? "COMPARISON PREVIEW" : "AUDIT PREVIEW"}</div>
          {(compare ? ["Website A", "Website B", "Signal comparison"] : ["AI visibility", "Accessibility", "Performance"]).map((label, index) =>
            <div key={label} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <div style={{ display: "flex", fontSize: 20, fontWeight: 700 }}>{label}</div>
              <div style={{ display: "flex", width: "100%", height: 8, background: "#dcdde1", borderRadius: 8 }}>
                <div style={{ display: "flex", width: [82, 65, 74][index] + "%", background: index === 1 ? "#a3c641" : "#8265dd", borderRadius: 8 }} />
              </div>
            </div>)}
        </div>
      </div>
      <div style={{ display: "flex", borderTop: "1px solid #555669", paddingTop: 20, fontSize: 17, color: "#c6c8d3" }}>SEO  ·  AI discovery  ·  Accessibility  ·  Benchmarking</div>
    </div>,
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" } }
  );
}
