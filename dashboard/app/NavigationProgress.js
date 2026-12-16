"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Only show progress for a route that actually takes time to load.
const SHOW_DELAY_MS = 180;
const MIN_VISIBLE_MS = 180;

export default function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [visible, setVisible] = useState(false);
  const showTimer = useRef(null);
  const hideTimer = useRef(null);
  const shownAt = useRef(0);
  const pending = useRef(false);

  useEffect(() => {
    // Next adds its live route announcer directly to the body. Give its host
    // a named landmark so announcements remain navigable by assistive technology.
    function labelRouteAnnouncer() {
      for (const announcer of document.querySelectorAll("next-route-announcer")) {
        announcer.setAttribute("role", "region");
        announcer.setAttribute("aria-label", "Page navigation announcements");
      }
    }
    labelRouteAnnouncer();
    const observer = new MutationObserver(labelRouteAnnouncer);
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function finish() {
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
      pending.current = false;
      const remaining = shownAt.current ? Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current)) : 0;
      hideTimer.current = setTimeout(() => {
        setVisible(false);
        shownAt.current = 0;
      }, remaining);
    }
    function onClick(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target.closest?.("a[href]");
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      let url;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return; // An invalid link must not interrupt navigation.
      }
      if (url.origin !== window.location.origin || !["http:", "https:"].includes(url.protocol) ||
          (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
      pending.current = true;
      showTimer.current = setTimeout(() => {
        if (!pending.current) return;
        if (!shownAt.current) shownAt.current = Date.now();
        setVisible(true);
      }, SHOW_DELAY_MS);
      // A canceled navigation should never leave the indicator on screen.
      hideTimer.current = setTimeout(finish, 10000);
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", finish);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", finish);
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!pending.current) return;
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
    pending.current = false;
    const remaining = shownAt.current ? Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current)) : 0;
    hideTimer.current = setTimeout(() => {
      setVisible(false);
      shownAt.current = 0;
    }, remaining);
  }, [pathname, search]);

  return <div className={"navigationProgress" + (visible ? " isVisible" : "")} aria-hidden="true"><span /></div>;
}
