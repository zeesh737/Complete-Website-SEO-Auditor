"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Particles, { ParticlesProvider } from "@tsparticles/react";
import { loadSlim } from "@tsparticles/slim";

export default function HeroParticles() {
  const [motionAllowed, setMotionAllowed] = useState(false);
  const init = useCallback(async (engine) => {
    await loadSlim(engine);
  }, []);
  const options = useMemo(() => ({
    fullScreen: { enable: false },
    fpsLimit: 50,
    detectRetina: true,
    pauseOnBlur: true,
    interactivity: {
      detectsOn: "window",
      events: {
        onClick: { enable: true, mode: "push" },
        onHover: { enable: true, mode: "grab" },
        resize: { enable: true },
      },
      modes: {
        push: { quantity: 3 },
        grab: { distance: 175, links: { opacity: 0.9 } },
      },
    },
    particles: {
      color: { value: ["#dcff62", "#b7a2ff", "#ffffff"] },
      links: {
        enable: true,
        distance: 155,
        color: "#e3ddff",
        opacity: 0.46,
        width: 1.2,
        shadow: { enable: true, blur: 5, color: "#8f72ff" },
      },
      move: { enable: true, direction: "none", outModes: { default: "out" }, random: true, speed: 0.6, straight: false },
      number: { value: 76, density: { enable: true, area: 720 } },
      opacity: { value: { min: 0.6, max: 0.92 } },
      shape: { type: "circle" },
      size: { value: { min: 2.1, max: 3.6 } },
      shadow: { enable: true, color: "#dcff62", blur: 6 },
    },
  }), []);

  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setMotionAllowed(!preference?.matches);
    updateMotion();
    preference?.addEventListener?.("change", updateMotion);
    return () => preference?.removeEventListener?.("change", updateMotion);
  }, []);

  if (!motionAllowed) return null;
  return <ParticlesProvider init={init}><Particles id="homepage-tool-particles" className="heroParticles" options={options} /></ParticlesProvider>;
}
