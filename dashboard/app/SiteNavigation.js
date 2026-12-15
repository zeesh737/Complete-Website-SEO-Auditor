"use client";

import ActionIcon from "./ActionIcon";

import Link from "next/link";
import MobileNavMenu from "./MobileNavMenu";

const sections = [
  ["capabilities", "Capabilities"],
  ["signals", "What we check"],
  ["compare-sites", "Benchmarking"],
  ["how-it-works", "How it works"],
  ["faq", "FAQ"],
];

function handleLocalAction(event, action) {
  if (!action || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  action();
}

export default function SiteNavigation({ active, onOverview, onRunAudit }) {
  return <nav className="homeNav siteNavigation" aria-label="Site navigation">
    <Link className="homeNavBrand" href="/" aria-label="Audit Studio home" onClick={event => handleLocalAction(event, onOverview)}>
      <span className="siteFooterMonogram siteBrandMark homeBrandMark" aria-hidden="true">
        <img className="brandMarkArtwork" src="/zeeshan-mark.svg" alt="" width="64" height="64"/>
      </span><b>AUDIT STUDIO</b>
    </Link>
    <div className="homeNavLinks desktopNavLinks">
      {sections.map(([id, label]) => active === "home"
        ? <a key={id} href={"#" + id}>{label}</a>
        : <Link key={id} href={"/#" + id}>{label}</Link>)}
    </div>
    <div className="homeNavActions">
      <Link className="homeNavCompare" href="/compare" aria-current={active === "compare" ? "page" : undefined}>Compare sites <ActionIcon name="compare"/></Link>
      {onRunAudit
        ? <button type="button" className="homeNavCta" onClick={onRunAudit}>Run an audit <ActionIcon name="external"/></button>
        : <Link className="homeNavCta" href="/?view=audit">Run an audit <ActionIcon name="external"/></Link>}
    </div>
    <MobileNavMenu>
      {sections.map(([id, label]) => active === "home"
        ? <a key={id} href={"#" + id}>{label}</a>
        : <Link key={id} href={"/#" + id}>{label}</Link>)}
    </MobileNavMenu>
  </nav>;
}
