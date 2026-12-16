// Present audit metadata as readable values. HTML and code samples remain code blocks.
function labelFor(key) {
  return String(key).replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ")
    .replace(/^./, char => char.toUpperCase());
}

export default function EvidenceData({ value }) {
  if (value == null) return <span>Not available</span>;
  if (Array.isArray(value)) {
    if (!value.length) return <span>No entries</span>;
    return <ul className="evidenceDataList">{value.map((item, index) =>
      <li key={index}><EvidenceData value={item}/></li>)}</ul>;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value);
    if (!entries.length) return <span>No details</span>;
    return <dl className="evidenceData">{entries.map(([key, item]) =>
      <div key={key}><dt>{labelFor(key)}</dt><dd><EvidenceData value={item}/></dd></div>)}</dl>;
  }
  return <span className="evidenceValue">{String(value)}</span>;
}
