import Link from "next/link";
import SiteNavigation from "../SiteNavigation";
import { guides, guidePath } from "../publicContent";
import { publicMetadata } from "../publicMetadata";

export const metadata = publicMetadata("/guides", "Website audit guides", "Practical guides to AI visibility, accessibility audits, and website benchmarking.");

export default function GuidesPage() {
  return <main className="publicPage">
    <SiteNavigation active="guide"/>
    <section className="publicReading">
      <p className="homeEyebrow">Resource library</p>
      <h1>Website audit guides</h1>
      <p className="readingLead">Practical explanations for interpreting audit evidence and deciding what to improve.</p>
      <div className="readingCards">{guides.map(guide => <Link href={guidePath(guide)} key={guide.slug}><small>{guide.category}</small><strong>{guide.title}</strong><span>{guide.description}</span><b>Read guide →</b></Link>)}</div>
    </section>
  </main>;
}
