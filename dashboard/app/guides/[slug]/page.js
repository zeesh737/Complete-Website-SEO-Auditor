import Link from "next/link";
import { notFound } from "next/navigation";
import SiteNavigation from "../../SiteNavigation";
import { guides, guidePath } from "../../publicContent";
import { publicMetadata } from "../../publicMetadata";
import { publicPageStructuredData, serializeStructuredData } from "../../siteStructuredData";

export const dynamicParams = false;
export function generateStaticParams() { return guides.map(guide => ({ slug: guide.slug })); }
export function generateMetadata({ params }) {
  const guide = guides.find(item => item.slug === params.slug);
  if (!guide) return {};
  return publicMetadata(guidePath(guide), guide.title, guide.description);
}

export default function GuidePage({ params }) {
  const guide = guides.find(item => item.slug === params.slug);
  if (!guide) notFound();
  return <main className="publicPage">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(publicPageStructuredData(guidePath(guide), guide.title, guide.description)) }}/>
    <SiteNavigation active="guide"/>
    <article className="publicReading">
      <nav className="readingBreadcrumb" aria-label="Breadcrumb"><Link href="/">Overview</Link><span aria-hidden="true"> / </span><Link href="/guides">Guides</Link><span aria-hidden="true"> / </span><span aria-current="page">{guide.category}</span></nav>
      <p className="homeEyebrow">{guide.category} guide</p>
      <h1>{guide.title}</h1>
      <p className="readingLead">{guide.description}</p>
      {guide.sections.map(([heading, text]) => <section key={heading}><h2>{heading}</h2><p>{text}</p></section>)}
      <Link className="readingLink" href={guide.related}>{guide.relatedLabel} <span aria-hidden="true">→</span></Link>
      <aside className="readingRelated" aria-label="More guides"><h2>More guides</h2>{guides.filter(item => item.slug !== guide.slug).map(item => <Link key={item.slug} href={guidePath(item)}>{item.title} →</Link>)}</aside>
    </article>
  </main>;
}
