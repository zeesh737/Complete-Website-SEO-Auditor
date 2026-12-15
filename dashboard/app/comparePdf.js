import { jsPDF } from "jspdf";

// A4 report using vector text and shapes so the export stays sharp at any zoom.
export function downloadComparison({ left, right, labels, severities, value, hostname }) {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = 178, L = 16, R = L + W, bottom = 276;
  const ink = [32, 38, 49], muted = [82, 91, 107], line = [219, 222, 230];
  const paper = [246, 247, 250], white = [255, 255, 255];
  const lime = [199, 239, 80], violet = [102, 77, 191];
  const severityColors = {
    critical: [166, 43, 53], high: [161, 75, 20],
    medium: [116, 87, 15], low: [42, 96, 114]
  };
  const sides = [left, right];
  const clean = input => String(input ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
  const font = (size, bold = false, color = ink) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size); doc.setTextColor(...color);
  };
  const text = (s, x, y, size = 10, bold = false, color = ink, opts = {}) => {
    font(size, bold, color); doc.text(clean(s), x, y, opts);
  };
  const box = (x, y, w, h, fill, stroke = null, radius = 2) => {
    doc.setFillColor(...fill);
    if (stroke) doc.setDrawColor(...stroke);
    doc.roundedRect(x, y, w, h, radius, radius, stroke ? "FD" : "F");
  };
  const rule = y => { doc.setDrawColor(...line); doc.setLineWidth(.25); doc.line(L, y, R, y); };
  const wrap = (s, width, size = 10, bold = false) => {
    font(size, bold); return doc.splitTextToSize(clean(s), width);
  };
  const drawLines = (lines, x, y, size, bold, color, leading) => {
    font(size, bold, color);
    lines.forEach((part, i) => doc.text(part, x, y + i * leading));
  };
  const score = n => Number.isFinite(n) ? String(n) + "/100" : "Not tested";
  const diff = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? Math.round((b-a)*10)/10 : null;
  const deltaLabel = n => n == null ? "Unavailable" : n === 0 ? "Equal" : (n > 0 ? "+" : "") + n;
  const dateLabel = raw => {
    if (!raw) return "Date unavailable";
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? "Date unavailable" : d.toLocaleString();
  };
  const name = side => clean(hostname(side.audit.websiteUrl) || "Website");
  let y = 0;
  function pageHeader(first = false) {
    const h = first ? 43 : 19;
    doc.setFillColor(...ink); doc.rect(0, 0, 210, h, "F");
    doc.setFillColor(...lime); doc.rect(0, h-1.3, 210, 1.3, "F");
    box(L, 5, 9, 9, lime, null, 1.5);
    text("Z", L+4.5, 11.5, 12, true, ink, {align:"center"});
    text("AUDIT STUDIO", L+12, 10.8, 9, true, white);
    text("BENCHMARK REPORT", R, 10.8, 8, true, [204,210,222], {align:"right"});
    if (first) {
      text("Website comparison", L, 27, 24, true, white);
      text("Search, AI readiness and performance", L, 36, 10, false, [211,216,226]);
    }
    y = h + 10;
  }
  function newPage() { doc.addPage(); pageHeader(); }
  function ensure(h) { if (y + h > bottom) newPage(); }
  function section(title, kicker) {
    ensure(20);
    if (kicker) { text(kicker.toUpperCase(), L, y, 8, true, violet); y += 6; }
    text(title, L, y, 16, true); y += 6;
  }
  pageHeader(true);
  section("Executive summary", "01 / Overview");
  const cardW = (W-6)/2;
  // Cards grow to fit long hostnames and URLs.
  const cardNames = sides.map(s => wrap(name(s), cardW-8, 13, true));
  const cardUrls = sides.map(s => {
    const url = clean(s.audit.websiteUrl);
    return wrap(url.length > 180 ? url.slice(0, 177) + "..." : url, cardW-8, 8);
  });
  const cardDates = sides.map(s => wrap("Audit: " + dateLabel(s.audit.completedAt || s.audit.startedAt), cardW-8, 8));
  const cardH = 31 + Math.max(...cardNames.map(v => v.length*5.5)) +
    Math.max(...cardUrls.map(v => v.length*3.8)) + Math.max(...cardDates.map(v => v.length*3.8));
  sides.forEach((s, i) => {
    const x = L + i*(cardW+6), accent = i ? violet : [76, 111, 29];
    box(x, y, cardW, cardH, paper, line);
    text(i ? "B  /  COMPARISON" : "A  /  BASELINE", x+4, y+6, 8, true, accent);
    let cy = y+13;
    drawLines(cardNames[i], x+4, cy, 13, true, ink, 5.5);
    cy += Math.max(...cardNames.map(v => v.length*5.5));
    drawLines(cardUrls[i], x+4, cy, 8, false, muted, 3.8);
    cy += Math.max(...cardUrls.map(v => v.length*3.8)) + 4;
    text(Number.isFinite(s.audit.overallScore) ? score(s.audit.overallScore) : "Not scored", x+4, cy, 16, true, ink);
    text("Overall score", x+4, cy+5, 8, false, muted);
    drawLines(cardDates[i], x+4, cy+11, 8, false, muted, 3.8);
  });
  y += cardH + 7;
  const overall = diff(left.audit.overallScore, right.audit.overallScore);
  const insight = overall == null ? "An overall score difference is unavailable." :
    overall === 0 ? "Both websites have the same overall score." :
      "Website " + (overall > 0 ? "B" : "A") + " leads by " + Math.abs(overall) + " points on the overall score.";
  box(L, y, W, 12, [237, 243, 220]);
  text(insight, L+4, y+7.6, 10, true, [49, 70, 27]); y += 21;

  section("Signal comparison", "02 / Scores");
  const tableHead = () => {
    box(L, y, W, 9, ink, null, 1);
    text("SIGNAL", L+3, y+5.8, 8, true, white);
    text("A / BASELINE", 91, y+5.8, 8, true, white);
    text("B / COMPARE", 123, y+5.8, 8, true, white);
    text("B - A", R-3, y+5.8, 8, true, white, {align:"right"}); y += 9;
  };
  ensure(21); tableHead();
  Object.keys(labels).forEach((key, i) => {
    const a = value(left.audit, key), b = value(right.audit, key);
    if (a == null && b == null) return;
    if (y+12 > bottom) { newPage(); section("Signal comparison continued"); tableHead(); }
    if (i%2 === 0) { doc.setFillColor(...paper); doc.rect(L, y, W, 12, "F"); }
    text(labels[key], L+3, y+7.5, 10, true);
    text(score(a), 91, y+7.5, 9, false, muted);
    text(score(b), 123, y+7.5, 9, false, muted);
    text(deltaLabel(diff(a,b)), R-3, y+7.5, 9, true, violet, {align:"right"});
    y += 12; rule(y);
  });
  y += 6;
  const note = wrap("Differences are B minus A. Performance averages available mobile and desktop lab scores. Missing checks are excluded. Timing and test coverage can affect results.", W, 9);
  for (const part of note) { ensure(4.5); text(part, L, y, 9, false, muted); y += 4.5; }
  y += 6;
  ensure(40); section("Findings by severity", "03 / Risk distribution");
  const sw = (W-9)/4;
  severities.forEach((s, i) => {
    const x = L+i*(sw+3);
    box(x, y, sw, 22, paper, line);
    text(s.toUpperCase(), x+3, y+5.5, 8, true, severityColors[s] || muted);
    text("A  " + left.issues.filter(v => v.severity === s).length, x+3, y+14, 11, true);
    text("B  " + right.issues.filter(v => v.severity === s).length, x+3, y+19, 9, false, muted);
  });
  y += 28;

  sides.forEach((side, i) => {
    if (i) newPage();
    else { y += 5; ensure(45); }
    section("Priority findings", "04 / Website " + (i ? "B" : "A"));
    const siteLines = wrap(name(side), W, 12, true);
    drawLines(siteLines, L, y, 12, true, muted, 5.5); y += siteLines.length*5.5 + 5;
    const ordered = side.issues.slice().sort((a,b) => severities.indexOf(a.severity)-severities.indexOf(b.severity)).slice(0,5);
    if (!ordered.length) { text("No findings recorded.", L, y, 10, false, muted); return; }
    text("Up to five findings, ordered by severity.", L, y, 9, false, muted); y += 9;
    ordered.forEach((issue, index) => {
      const title = wrap((index+1) + ". " + (issue.title || "Untitled finding"), W-10, 11, true);
      const rec = issue.recommendation ? wrap(issue.recommendation, W-10, 10) : [];
      const titleH = title.length*5, recH = rec.length*4.7;
      // Keep normal cards together. Long recommendations flow onto subsequent pages.
      const h = 13+titleH+(rec.length ? 7+recH : 0);
      if (h < 220) ensure(h+4);
      else ensure(24);
      const color = severityColors[issue.severity] || muted;
      box(L, y, W, 8, paper);
      text(String(issue.severity || "Unclassified").toUpperCase(), L+4, y+5.5, 8, true, color);
      y += 13;
      for (const part of title) { ensure(5); text(part, L+3, y, 11, true); y += 5; }
      if (rec.length) {
        y += 2; ensure(7); text("RECOMMENDED ACTION", L+3, y, 8, true, violet); y += 5;
        for (const part of rec) { ensure(4.7); text(part, L+3, y, 10, false, muted); y += 4.7; }
      }
      y += 4; rule(y); y += 6;
    });
  });
  const pages = doc.getNumberOfPages();
  for (let p=1; p<=pages; p++) {
    doc.setPage(p); rule(282);
    text("AUDIT STUDIO  /  Benchmark report", L, 289, 8, true, muted);
    text(p + " / " + pages, R, 289, 8, false, muted, {align:"right"});
  }
  const slug = s => name(s).replace(/[^a-z0-9.-]/gi,"-").slice(0,55);
  doc.save("comparison-" + slug(left) + "-vs-" + slug(right) + ".pdf");
}
