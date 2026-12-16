"use client";

import ActionIcon from "./ActionIcon";

import { useState } from "react";
import Link from "next/link";

const signals = [
  { name: "AI visibility", detail: "Compare observable discovery signals, including crawler access, structured data and content clarity.", scores: [78, 88] },
  { name: "Technical SEO", detail: "Review technical checks and identify where each site has stronger evidence.", scores: [92, 81] },
  { name: "Performance", detail: "Compare available mobile and desktop lab scores, with missing checks excluded.", scores: [64, 73] }
];

export default function HomeComparisonSection() {
  const [selected, setSelected] = useState(0);
  const signal = signals[selected];
  return <section className="homeSection homeCompareSection" id="compare-sites" aria-labelledby="home-compare-title">
    <div className="homeSectionIntro">
      <div><p className="homeEyebrow">Website benchmarking</p>
        <h2 id="home-compare-title">See how two websites stack up.</h2>
        <p>Compare your site with a competitor or another public URL. Explore the same audit signals side by side and find where to focus next.</p>
      </div>
    </div>
    <div className="homeComparePanel">
      <div className="homeCompareCopy">
        <p className="homeEyebrow">Explore the comparison</p>
        <div className="homeCompareChoices" role="group" aria-label="Preview comparison signals">
          {signals.map((item, i) => <button key={item.name} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}>{item.name}</button>)}
        </div>
        <p className="homeCompareDetail" aria-live="polite">{signal.detail}</p>
        <Link className="homeNavCta" href="/compare">Compare sites <ActionIcon name="external"/></Link>
      </div>
      <div className="homeCompareExample">
        <div className="homeCompareExampleHead"><b>{signal.name}</b><small>Illustrative preview</small></div>
        {[0,1].map(i => <div className="homeCompareBarRow" key={i}>
          <span>Website {i ? "B" : "A"}</span><div className="homeCompareBar"><i style={{width: signal.scores[i] + "%"}}/></div><b>{signal.scores[i]}/100</b>
        </div>)}
      </div>

    </div>
  </section>;
}
