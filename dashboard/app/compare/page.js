import CompareWorkspace from "../CompareWorkspace";
import { siteOrigin, publicStructuredData, serializeStructuredData } from "../siteStructuredData";

import { publicMetadata } from "../publicMetadata";

export const metadata = publicMetadata("/compare", "Website comparison", "Compare two public websites across search visibility, performance, and technical audit signals.");

export default function ComparePage() {
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(publicStructuredData("compare")) }}/><CompareWorkspace /></>;
}
