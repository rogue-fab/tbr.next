"use client";

import { Big_Shoulders_Display } from "next/font/google";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import BendingTube, { MAX_PULL, SPRING_ANGLE, finished, type TubeProps } from "./BendingTube";
import { HERO_CHANGE, HERO_EVENT, canBend, type HeroModel, type HeroPick } from "../lib/heroPick";

const display = Big_Shoulders_Display({ subsets: ["latin"], weight: ["800"], display: "swap" });

const SIZES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
const FRACTION: Record<string, string> = { "1": "1", "1.25": "1¼", "1.5": "1½", "1.75": "1¾", "2": "2", "2.25": "2¼", "2.5": "2½" };
const BUDGETS: (number | null)[] = [1000, 1500, 2000, 4000, null];
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

type Extras = {
  /** Draws the bender. The flat drawing unless a page passes something else. */
  Tube?: ComponentType<TubeProps>;
  /** Shown above the three results. */
  above?: (pick: HeroPick) => ReactNode;
  note?: ReactNode;
};

export default function HomeHero({ models, Tube = BendingTube, above, note }: { models: HeroModel[] } & Extras) {
  const [od, setOd] = useState(1.75);
  // The tube is pulled past the angle you want, then springs back to it when you let go.
  const [pull, setPull] = useState(96);
  const [spring, setSpring] = useState(1);
  const [budget, setBudget] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const touched = useRef(false);
  const raf = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const release = () => {
    cancelAnimationFrame(raf.current);
    if (calm()) return setSpring(1);
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 750);
      // Snaps back, overshoots a little and settles.
      setSpring(k < 1 ? 1 - Math.exp(-6 * k) * Math.cos(15 * k) : 1);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const bend = (deg: number) => {
    touched.current = true;
    clearTimeout(timer.current);
    cancelAnimationFrame(raf.current);
    setSpring(0);
    setPull(deg);
  };
  const slide = (deg: number) => { bend(deg); timer.current = setTimeout(release, 450); };

  // One bend on arrival: pull to 96°, let go, settle at 90°. Skipped for people who ask for less motion.
  useEffect(() => {
    setLive(true);
    if (calm()) return;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 1100);
      setSpring(0);
      setPull(96 * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf.current = requestAnimationFrame(step);
      else release();
    };
    raf.current = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf.current); clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Benders are matched on the angle you end up with. The list ignores the arrival animation, so it doesn't flicker.
  const asked = touched.current ? finished(pull) : 90;
  const shown = Math.round(spring > 0 ? finished(pull) : pull);
  const { total, best } = useMemo(() => {
    const ok = models.filter((m) => canBend(m, { od, angle: asked, budget })).sort((a, b) => b.score - a.score);
    const brands = new Set<string>();
    // One per maker, so no brand can fill the list.
    return { total: ok.length, best: ok.filter((m) => !brands.has(m.brand) && brands.add(m.brand)).slice(0, 3) };
  }, [models, od, asked, budget]);

  // Lets the table below offer the same picks as a filter.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent<HeroPick>(HERO_CHANGE, { detail: { od, angle: asked, budget } }));
  }, [od, asked, budget]);

  const seeAll = () => {
    window.dispatchEvent(new CustomEvent<HeroPick>(HERO_EVENT, { detail: { od, angle: asked, budget } }));
    document.getElementById("compare-table")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const chip = (on: boolean) =>
    `min-h-[44px] rounded-md border-2 border-[color:var(--hb-edge)] px-0 text-base sm:px-3.5 font-bold tabular-nums transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-edge)] ${on ? "bg-[var(--hb-btn)] text-[color:var(--hb-btn-ink)]" : "bg-transparent text-[color:var(--hb-ink)] hover:bg-[var(--hb-panel)]"}`;

  return (
    <section className="relative -mt-8 overflow-hidden bg-[var(--hb-bg)] text-[color:var(--hb-ink)]" style={{ marginInline: "calc(50% - 50vw)" }}>
      <div className="mx-auto grid max-w-6xl items-center gap-x-10 px-6 pb-8 pt-8 lg:grid-cols-[1.02fr_1fr] lg:pb-10 lg:pt-10">
        <div>
          <h1 className={`${display.className} text-[3.4rem] leading-[0.9] sm:text-7xl lg:text-[5.6rem]`}>
            Bend first.<br />Buy second.
          </h1>
          <p className="mt-4 max-w-md text-lg font-medium leading-snug">
            {models.length} tube benders, scored on what their makers publish. Pick your tube, bend it to the angle you need, and see which ones can do it.
          </p>

          <fieldset className="mt-5">
            <legend className="text-sm font-bold">Tube size (OD)</legend>
            <div className="mt-1.5 grid grid-cols-7 gap-1.5 sm:flex">
              {SIZES.map((s) => (
                <button key={s} type="button" aria-pressed={od === s} aria-label={`${s} inch`} onClick={() => setOd(s)} className={chip(od === s)}>{FRACTION[String(s)]}&quot;</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-4">
            <legend className="text-sm font-bold">Most you&apos;d spend on a complete setup</legend>
            <div className="mt-1.5 grid grid-cols-5 gap-1.5 sm:flex">
              {BUDGETS.map((b) => (
                <button key={String(b)} type="button" aria-pressed={budget === b} onClick={() => setBudget(b)} className={chip(budget === b)}>{b == null ? "Any" : usd(b)}</button>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="mx-auto mt-5 w-full max-w-md lg:mt-0 lg:max-w-none">
          <Tube od={od} pull={pull} spring={spring} live={live} onPull={bend} onRelease={release} />
          <label className="-mt-2 flex items-center gap-3 text-sm font-bold lg:-mt-4">
            Bend angle
            <input type="range" min={0} max={MAX_PULL} step={1} value={Math.round(pull)} onChange={(e) => slide(Number(e.target.value))} aria-valuetext={`Pulled to ${Math.round(pull)} degrees, springs back to ${finished(pull)}`} className="h-11 flex-1 accent-[color:var(--hb-btn)]" />
            <span data-angle="" className={`${display.className} w-20 text-right text-4xl tabular-nums`}>{shown}°</span>
          </label>
          <p className="text-sm font-medium">Tube springs back when you let go. We used {Math.round(SPRING_ANGLE * 100)}% here, but it varies with the tube and radius.{note}</p>
        </div>

        <div className="mt-6 lg:col-span-2">
          {above?.({ od, angle: asked, budget })}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="text-xl font-bold" aria-live="polite">
              {total === 0 ? "None of them can do that at this price." : `${total} of ${models.length} can do it.`}
              {best.length > 1 && <span className="font-medium"> Best from each maker:</span>}
            </p>
            {total > 0 && (
              <button type="button" onClick={seeAll} className="min-h-[44px] rounded-md bg-[var(--hb-btn)] px-5 text-base font-bold text-[color:var(--hb-btn-ink)] hover:bg-[var(--hb-btn-hover)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-edge)]">
                {total === 1 ? "See it in the table" : `Compare all ${total}`}
              </button>
            )}
          </div>
          <ul className="mt-3 grid min-h-[76px] gap-2 sm:grid-cols-3">
            {best.map((m) => (
              <li key={m.slug}>
                <Link href={`/reviews/${m.slug}`} className="flex h-full items-center gap-3 rounded-md bg-[var(--hb-panel)] px-4 py-3 text-[color:var(--hb-ink)] hover:bg-[var(--hb-panel-hover)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-edge)]">
                  <span className="shrink-0 text-center">
                    <span className="block text-xs font-bold text-[color:var(--hb-sub)]">Score</span>
                    <span data-score="" className="relative mx-2.5 mb-1.5 mt-1 grid h-16 w-16 place-items-center rounded-md bg-[var(--hb-btn)] text-[color:var(--hb-btn-ink)]">
                      <span className={`${display.className} -mt-1.5 text-5xl leading-none tabular-nums`}>{m.score}</span>
                      <span className="absolute -bottom-1.5 -right-2.5 rounded bg-[var(--hb-panel)] px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums text-[color:var(--hb-ink)] ring-2 ring-[color:var(--hb-btn)]">/100</span>
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bold leading-tight">{m.name}</span>
                    <span className="block text-sm text-[color:var(--hb-sub)]">{m.price != null ? `from ${usd(m.price)}, ready to bend` : "no price published"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm font-medium">
            Built by Joseph Gambino, a mechanical engineer who also owns RogueFab, one of the brands scored here. <Link href="/about#fairness" className="underline underline-offset-2">How we keep that fair</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
