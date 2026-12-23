"use client";

import { useEffect, useState } from "react";
import type { ExecSummary, Tone } from "../../../lib/execSummary";

const API = "/api/admin/analytics/summary";
const LOOK_MS = 5000;

/** Loads the summary once, and records a visit after 5 seconds of actually looking. */
export function useExecSummary(enabled: boolean) {
  const [summary, setSummary] = useState<ExecSummary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    let looked = false;
    let shown = false;
    let timer: number | undefined;
    const save = () => void fetch(API, { method: "POST", keepalive: true }).catch(() => {});
    const watch = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") {
        if (looked) save(); // keep "last seen" at the end of the visit
      } else if (shown && !looked && !navigator.webdriver) {
        timer = window.setTimeout(() => {
          looked = true;
          save();
        }, LOOK_MS);
      }
    };
    document.addEventListener("visibilitychange", watch);
    fetch(API, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (gone) return;
        if (!j?.ok) return setFailed(true);
        setSummary(j.data as ExecSummary);
        shown = true; // only a summary that was really shown counts as seen
        watch();
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
      if (looked) save();
    };
  }, [enabled]);

  return { summary, failed };
}

const DOT: Record<Tone, string> = {
  good: "bg-emerald-500",
  bad: "bg-rose-500",
  warn: "bg-amber-500",
  flat: "bg-gray-400",
  info: "bg-blue-500",
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function ago(iso: string): string {
  const h = (Date.now() - Date.parse(iso)) / 3_600_000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} minutes ago`;
  if (h < 48) return `${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function ExecSummaryCard({ summary: s, failed }: { summary: ExecSummary | null; failed: boolean }) {
  return (
    <section
      aria-label="Executive summary"
      className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-5 shadow-sm dark:border-blue-900 dark:from-blue-950/50 dark:to-gray-900"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">Executive summary</h3>
        {s && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {s.lastSeen ? `Since your last visit, ${ago(s.lastSeen)} (${when(s.lastSeen)})` : "Your first visit: showing the last 7 days"}
            {s.window.capped && ". Showing the most recent 90 days"}
          </span>
        )}
      </div>
      {!s ? (
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{failed ? "The summary could not be loaded. The numbers below are unaffected." : "Working out what changed…"}</p>
      ) : (
        <>
          <p className="mt-2 text-lg font-semibold leading-snug text-gray-900 dark:text-gray-50">{s.headline}</p>
          {s.items.length > 0 && (
            <ul className="mt-3 grid gap-x-8 gap-y-3 md:grid-cols-2">
              {s.items.map((it) => (
                <li key={it.title} className="flex gap-2.5 text-sm">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[it.tone]}`} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="break-words font-semibold text-gray-900 dark:text-gray-100">{it.title}</span>
                    <span className="block break-words text-gray-600 dark:text-gray-400">{it.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {s.items.length > 0 && (
            <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
              {s.compared ? `Compared with ${s.compared}. Small random changes are called flat.` : "Nothing earlier was recorded to compare with yet."} Google
              ranking positions aren&apos;t included: they need Google Search Console.
            </p>
          )}
        </>
      )}
    </section>
  );
}
