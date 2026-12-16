"use client";

import { useEffect, useState } from "react";

// Keep the decorative canvas off the mobile critical path and respect motion preferences.
export default function DeferredHeroParticles() {
  const [Particles, setParticles] = useState(null);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 761px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let active = true;
    let timer;
    let idle;
    function update() {
      if (!query.matches) { setParticles(null); return; }
      const load = () => import("./HeroParticles").then(module => { if (active && query.matches) setParticles(() => module.default); }).catch(() => {});
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(load, { timeout: 1800 });
      else timer = window.setTimeout(load, 500);
    }
    update();
    query.addEventListener("change", update);
    return () => {
      active = false;
      query.removeEventListener("change", update);
      if (idle != null) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, []);
  return Particles ? <Particles /> : null;
}
