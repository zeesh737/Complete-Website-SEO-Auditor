export function score(checks,weights){const buckets={};for(const c of checks){if(!c.tested)continue;const b=buckets[c.category]??={earned:0,possible:0,testedChecks:0};const w=c.weight??1;b.possible+=w;b.earned+=w*(c.passed?1:0);b.testedChecks++}
 const categories=Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,v.possible?Math.round(v.earned/v.possible*1000)/10:null]));
 const active=Object.entries(categories).filter(([k,v])=>v!==null&&weights[k]>0),total=active.reduce((s,[k])=>s+weights[k],0);
 return {overall:total?Math.round(active.reduce((s,[k,v])=>s+weights[k]*v,0)/total*10)/10:null,categories,coverage:buckets,note:'Only tested checks contribute; untested categories are excluded.'}}
