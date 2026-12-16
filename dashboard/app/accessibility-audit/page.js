import AuditApp from "../AuditApp";
import AuditLandingContent from "../AuditLandingContent";
import { auditPages } from "../publicContent";
import { publicMetadata } from "../publicMetadata";
import { publicPageStructuredData, serializeStructuredData } from "../siteStructuredData";

const page = auditPages.accessibility;
export const metadata = publicMetadata(page.path, page.title, page.description);

export default function Page() {
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(publicPageStructuredData(page.path, page.title, page.description)) }}/><AuditApp initialView="accessibility" /><AuditLandingContent guideSlug={page.guide}/></>;
}
