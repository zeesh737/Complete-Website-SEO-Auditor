import Link from "next/link";
import { guides } from "./publicContent";

export default function AuditLandingContent({ guideSlug }) {
  const guide = guides.find(item => item.slug === guideSlug);
  return <section className="publicReading auditReading" aria-labelledby="audit-reading-title">
    <p className="homeEyebrow">Audit field guide</p>
    <h2 id="audit-reading-title">{guide.title}</h2>
    <p>{guide.description}</p>
    <p>{guide.sections[0][1]}</p>
    <Link className="readingLink" href={"/guides/" + guide.slug}>Read the full guide <span aria-hidden="true">→</span></Link>
  </section>;
}
