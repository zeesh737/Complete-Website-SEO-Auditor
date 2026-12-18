import Link from "next/link";
import SiteNavigation from "./SiteNavigation";

export default function NotFound() {
  return (
    <main className="notFoundPage">
      <SiteNavigation />
      <section className="notFoundCard" aria-labelledby="not-found-title">
        <div className="notFoundCopy">
          <p className="notFoundLabel"><span aria-hidden="true" /> Page not found</p>
          <h1 id="not-found-title">We couldn’t find this page.</h1>
          <p className="notFoundDescription">The address may have changed or the page may no longer exist. Return to Audit Studio or start a new website audit.</p>
          <div className="notFoundActions">
            <Link className="notFoundPrimary" href="/">Back to home <span aria-hidden="true">→</span></Link>
            <Link className="notFoundSecondary" href="/ai-visibility-audit">Run an audit</Link>
          </div>
        </div>
        <div className="notFoundVisual" aria-hidden="true">
          <div className="notFoundOrbit"><span>404</span></div>
        </div>
      </section>
    </main>
  );
}
