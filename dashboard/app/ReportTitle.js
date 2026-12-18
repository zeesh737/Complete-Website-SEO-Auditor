export default function ReportTitle({ url, accessibility = false, as: Tag = "b" }) {
  let destination;
  try {
    const parsed = new URL(url);
    if (["http:", "https:"].includes(parsed.protocol)) destination = parsed;
  } catch { /* Leave invalid website URLs as plain report titles. */ }
  const host = destination?.hostname.toLowerCase().replace(/^www\./, "");
  return <Tag>{accessibility ? "Accessibility report" : "Audit report"}{host && <> for <a className="reportTitleDomain" href={destination.href} target="_blank" rel="noopener noreferrer" aria-label={`Visit ${host} (opens in a new tab)`}>{host}</a></>}</Tag>;
}
