"use client";

import { useEffect, useId, useRef, useState } from "react";

// A disclosure navigation. Links remain normal links for keyboard and browser use.
export default function MobileNavMenu({ children }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    const desktop = window.matchMedia("(min-width: 1101px)");
    function onResize() { if (desktop.matches) setOpen(false); }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  return <div className="mobileNavMenu" ref={root}>
    <button ref={toggle} type="button" className="mobileNavToggle"
      aria-label={open ? "Close navigation menu" : "Open navigation menu"}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
      <span className="mobileNavGlyph" aria-hidden="true"><i/><i/><i/></span>
    </button>
    <div id={id} className="mobileNavPanel" hidden={!open}
      onClick={event => { if (event.target.closest("a, button")) setOpen(false); }}>
      {children}
    </div>
  </div>;
}
