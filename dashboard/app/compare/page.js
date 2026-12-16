import CompareWorkspace from "../CompareWorkspace";
import { siteOrigin, publicStructuredData, serializeStructuredData } from "../siteStructuredData";

export const metadata = {
  title: "Website comparison | Audit Studio",
  description: "Compare two public websites across search visibility, performance, and technical audit signals.",
  alternates: { canonical: siteOrigin() + "/compare" },
  openGraph: { title: "Website comparison | Audit Studio", description: "Compare two public websites across search visibility, performance, and technical audit signals.", url: siteOrigin() + "/compare", type: "website" }
};

export default function ComparePage() {
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeStructuredData(publicStructuredData("compare")) }}/><CompareWorkspace /></>;
}
