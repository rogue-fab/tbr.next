"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// First-party, cookie-free analytics. Sends tiny fire-and-forget beacons:
//  - "v" when a page is shown (landing vs in-site navigation),
//  - "e" with engagement (active visible time, scroll depth, word count) when
//    the page is hidden or left,
//  - "o" when a visitor clicks a link to another site.
// Nothing here blocks rendering: listeners are passive, the word count and
// content-blocker check run when the browser is idle, and sendBeacon never
// waits for a reply. Skips the admin area. Failures are swallowed.

function send(o: Record<string, unknown>) {
  try {
    const body = JSON.stringify(o);
    if (navigator.sendBeacon?.("/api/track", body)) return;
    fetch("/api/track", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch {
    /* ignore */
  }
}

let firstView = true;
let baitResult = -1; // -1 unknown, 0 not blocked, 1 blocked (checked once per page load)
const IDLE_CAP = 60_000; // longest gap between interactions we still count as reading

const idle = (fn: () => void): number =>
  typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500) as unknown as number;

export default function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    const q = new URLSearchParams(location.search);
    let tz = "";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      /* ignore */
    }
    send({
      t: "v",
      p: pathname,
      n: firstView ? "l" : "s",
      r: firstView ? document.referrer : "",
      us: q.get("utm_source") || "",
      uc: q.get("utm_campaign") || "",
      tz,
      gpc: nav.globalPrivacyControl ? 1 : 0,
      dnt: nav.doNotTrack === "1" ? 1 : 0,
      ck: nav.cookieEnabled ? 1 : 0,
      wd: nav.webdriver ? 1 : 0,
    });
    const checkBait = firstView;
    firstView = false;

    // ---- engagement for this page view ----
    let active = 0;
    let last = document.visibilityState === "visible" ? performance.now() : 0;
    let maxScroll = 0;
    let inter = 0;
    let words = 0;
    let sentOnce = false;
    let scrollQueued = false;

    const tick = () => {
      if (!last) return;
      const now = performance.now();
      active += Math.min(now - last, IDLE_CAP);
      last = now;
    };
    const measureScroll = () => {
      scrollQueued = false;
      const el = document.documentElement;
      const pct = el.scrollHeight > 0 ? ((window.scrollY + window.innerHeight) / el.scrollHeight) * 100 : 100;
      if (pct > maxScroll) maxScroll = Math.min(100, pct);
    };
    const onInteract = (e: Event) => {
      tick();
      if (e.type !== "mousemove") inter++;
      if (e.type === "scroll" && !scrollQueued) {
        scrollQueued = true;
        requestAnimationFrame(measureScroll);
      }
    };
    // Sent when the tab is hidden / page left. If the visitor comes back to the
    // same page, the extra time is sent later as a continuation (c: 1).
    const flush = () => {
      tick();
      if (sentOnce && active < 1000) return;
      send({
        t: "e",
        p: pathname,
        a: Math.round(active),
        s: Math.round(maxScroll),
        w: words,
        i: inter,
        ab: !sentOnce && baitResult >= 0 ? baitResult : undefined,
        c: sentOnce ? 1 : undefined,
      });
      sentOnce = true;
      active = 0;
      inter = 0;
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        flush();
        last = 0;
      } else {
        last = performance.now();
      }
    };

    const evs = ["scroll", "pointerdown", "keydown", "mousemove", "touchstart"];
    evs.forEach((t) => window.addEventListener(t, onInteract, { passive: true }));
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);

    const idleId = idle(() => {
      measureScroll();
      words = (document.querySelector("main")?.textContent || "").match(/\S+/g)?.length ?? 0;
      if (checkBait && baitResult < 0) {
        // Harmless invisible "ad-looking" box: content blockers hide it.
        const d = document.createElement("div");
        d.className = "adsbox ad-banner ad-placement pub_300x250 textads";
        d.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;";
        document.body.appendChild(d);
        window.setTimeout(() => {
          baitResult = d.offsetHeight === 0 || getComputedStyle(d).display === "none" ? 1 : 0;
          d.remove();
        }, 300);
      }
    });

    return () => {
      flush();
      evs.forEach((t) => window.removeEventListener(t, onInteract));
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleId);
      else clearTimeout(idleId);
    };
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (location.pathname.startsWith("/admin")) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      let url: URL;
      try {
        url = new URL(a.href, location.href);
      } catch {
        return;
      }
      if (!/^https?:$/.test(url.protocol) || url.host === location.host) return;
      send({ t: "o", p: location.pathname, h: url.origin });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
