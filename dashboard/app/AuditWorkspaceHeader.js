"use client";

import ActionIcon from "./ActionIcon";

import Link from "next/link";
import MobileNavMenu from "./MobileNavMenu";

export default function AuditWorkspaceHeader({ tab, onSelect, onOverview }) {
  const access = tab === "accessibility";
  return <>
    <nav className="homeNav workspaceNav" aria-label="Audit workspace">
      <button type="button" className="homeNavBrand" onClick={onOverview} aria-label="Audit Studio overview">
        <span className="siteFooterMonogram siteBrandMark homeBrandMark" aria-hidden="true"><img className="brandMarkArtwork" src="/zeeshan-mark.svg" alt="" width="64" height="64"/></span><b>AUDIT STUDIO</b>
      </button>
      <div className="workspaceNavLinks desktopNavLinks">
        <button type="button" aria-current={!access ? "page" : undefined} onClick={() => onSelect("ai")}>AI visibility</button>
        <button type="button" aria-current={access ? "page" : undefined} onClick={() => onSelect("accessibility")}>Accessibility</button>
      </div>
      <div className="homeNavActions">
        <Link className="homeNavCompare" href="/compare">Compare sites <ActionIcon name="compare"/></Link>
        <button type="button" className="workspaceOverview desktopNavSecondary" onClick={onOverview}>← Overview</button>
      </div>
      <MobileNavMenu>
        <button type="button" aria-current={!access ? "page" : undefined} onClick={() => onSelect("ai")}>AI visibility</button>
        <button type="button" aria-current={access ? "page" : undefined} onClick={() => onSelect("accessibility")}>Accessibility</button>
        <button type="button" onClick={onOverview}>Overview</button>
      </MobileNavMenu>
    </nav>
    <header className={"workspaceHero " + (access ? "workspaceHeroAccess" : "")}>
      <div className="workspaceHeroCopy">
        <p className="homeEyebrow">{access ? "Page accessibility" : "AI visibility & SEO"}</p>
        <h1>{access ? "Make every page easier to use." : "Understand how your site is discovered."}</h1>
        <p>{access ? "Review accessibility barriers, inspect affected elements, and plan practical fixes." : "Explore search and AI readiness signals, with evidence and clear next steps."}</p>
      </div>
      <div className="workspacePreview" aria-hidden="true">
        <div className="workspacePreviewHead"><span><i/><i/><i/></span><b>{access ? "ACCESSIBILITY PREVIEW" : "DISCOVERY PREVIEW"}</b></div>
        {(access ? ["Keyboard access", "Accessible names", "Color contrast"] : ["Crawler access", "Structured data", "AI-readable content"]).map((label,i) =>
          <div className="workspacePreviewRow" key={label}><span className="workspacePreviewIcon">{access ? ["⌨","◎","◐"][i] : ["✦","{ }","↗"][i]}</span>
            <span><b>{label}</b><i><em style={{"--preview-delay": `${i * .35}s`}}/></i></span>
            <span className="workspacePreviewCheck" aria-hidden="true"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true"><path d="m4 10 4 4 8-9"/></svg></span></div>)}
      </div>
    </header>

  </>;
}
