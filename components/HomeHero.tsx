"use client";

import { Big_Shoulders_Display } from "next/font/google";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

const display = Big_Shoulders_Display({ subsets: ["latin"], weight: ["800"], display: "swap" });

export type HeroModel = { slug: string; name: string; brand: string; score: number; price: number | null; od: number; angle: number | null };
/** Sent to the table below when someone asks to see every match. */
export type HeroPick = { od: number; angle: number; budget: number | null };
export const HERO_EVENT = "tbr:hero-pick";

const SIZES = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.5];
const FRACTION: Record<string, string> = { "1": "1", "1.25": "1¼", "1.5": "1½", "1.75": "1¾", "2": "2", "2.25": "2¼", "2.5": "2½" };
const BUDGETS: (number | null)[] = [1000, 2000, 4000, null];
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Which models can do it. A model whose maker gives no single bend angle only counts up to 90°. */
export const canBend = (m: { od: number; angle: number | null; price: number | null }, p: HeroPick) =>
  m.od + 0.001 >= p.od && (m.angle ?? 90) >= p.angle && (p.budget == null || (m.price != null && m.price <= p.budget));

const CX = 372, CY = 268, R = 128, LEG = 178, PX_PER_INCH = 27;
const at = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const; };

function Tube({ od, angle, onAngle, live }: { od: number; angle: number; onAngle: (a: number) => void; live: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const [held, setHeld] = useState(false);
  const w = od * PX_PER_INCH;
  const [bx, by] = at(angle, R);
  const t = (angle * Math.PI) / 180;
  const ex = bx + LEG * Math.cos(t), ey = by + LEG * Math.sin(t);
  const d = `M 6 ${CY - R} L ${CX} ${CY - R} A ${R} ${R} 0 0 1 ${bx.toFixed(2)} ${by.toFixed(2)} L ${ex.toFixed(2)} ${ey.toFixed(2)}`;

  const drag = (e: React.PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const dx = p.x - CX, dy = p.y - CY, dist = Math.max(Math.hypot(dx, dy), R + 1);
    // The grip sits out on the straight leg, so take off the lead that the leg adds.
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI - (Math.acos(R / dist) * 180) / Math.PI;
    if (deg < -90) deg += 360;
    onAngle(Math.round(Math.max(0, Math.min(180, deg)) / 5) * 5);
  };

  return (
    <svg
      ref={svg} viewBox="0 0 640 540" className="block h-auto w-full select-none overflow-visible" aria-hidden="true"
      onPointerMove={(e) => held && drag(e)} onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)}
    >
      {/* degree ring */}
      {Array.from({ length: 19 }, (_, i) => i * 10).map((g) => {
        const big = g % 30 === 0, on = g <= angle;
        const [x1, y1] = at(g, R + 62), [x2, y2] = at(g, R + (big ? 84 : 74)), [tx, ty] = at(g, R + 104);
        return (
          <g key={g} opacity={on ? 1 : 0.4}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1c1917" strokeWidth={big ? 4 : 2} />
            {big && <text x={tx} y={ty + 6} textAnchor="middle" fontSize="18" fontWeight="700" fill="#1c1917">{g}°</text>}
          </g>
        );
      })}
      {/* die */}
      <g transform={`rotate(${angle} ${CX} ${CY})`}>
        <circle cx={CX} cy={CY} r={R - w / 2 + 6} fill="#292524" />
        <circle cx={CX} cy={CY} r={R - w / 2 - 8} fill="none" stroke="#57534e" strokeWidth="2" />
        {[0, 90, 180, 270].map((g) => { const [x, y] = at(g + 45, 50); return <circle key={g} cx={x} cy={y} r="9" fill="#f97316" />; })}
        <circle cx={CX} cy={CY} r="20" fill="#a8a29e" /><circle cx={CX} cy={CY} r="9" fill="#292524" />
      </g>
      {/* tube: stacked strokes shade it round */}
      {[["#292524", w + 5], ["#78716c", w], ["#a8a29e", w * 0.78], ["#d6d3d1", w * 0.5], ["#fafaf9", w * 0.16]].map(([c, sw]) => (
        <path key={String(c)} d={d} fill="none" stroke={String(c)} strokeWidth={Number(sw)} strokeLinejoin="round" />
      ))}
      <rect x={0} y={CY - R - w / 2 - 4} width="9" height={w + 8} rx="3" fill="#292524" />
      {/* pressure die */}
      <rect x={CX - 118} y={CY - R - w / 2 - 34} width="112" height="31" rx="4" fill="#292524" />
      <g transform={`translate(${ex} ${ey}) rotate(${angle})`} style={{ cursor: held ? "grabbing" : "grab", touchAction: "none" }}
        onPointerDown={(e) => { svg.current?.setPointerCapture(e.pointerId); setHeld(true); }}>
        <rect x={-86} y={-Math.max(w, 56) / 2 - 14} width="130" height={Math.max(w, 56) + 28} fill="transparent" />
        <rect x={-12} y={-w / 2 - 7} width="20" height={w + 14} rx="5" fill="#1c1917" />
        {live && <circle r="25" cx="34" fill="#fff" stroke="#1c1917" strokeWidth="4" />}
        {live && <path d="M34 -12 V12 M28 -6 L34 -12 L40 -6 M28 6 L34 12 L40 6" stroke="#1c1917" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      </g>
    </svg>
  );
}

export default function HomeHero({ models }: { models: HeroModel[] }) {
  const [od, setOd] = useState(1.75);
  const [angle, setAngle] = useState(90);
  const [budget, setBudget] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const touched = useRef(false);

  // One bend on arrival, from straight to 90°. Skipped for people who ask for less motion.
  useEffect(() => {
    setLive(true);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      if (touched.current) return;
      const k = Math.min(1, (now - t0) / 1100);
      setAngle(90 * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  const bend = (a: number) => { touched.current = true; setAngle(a); };

  // Results ignore the arrival animation, so the list doesn't flicker while the tube moves.
  const asked = touched.current ? angle : 90;
  const { total, best } = useMemo(() => {
    const ok = models.filter((m) => canBend(m, { od, angle: asked, budget })).sort((a, b) => b.score - a.score);
    const brands = new Set<string>();
    // One per maker, so no brand can fill the list.
    return { total: ok.length, best: ok.filter((m) => !brands.has(m.brand) && brands.add(m.brand)).slice(0, 3) };
  }, [models, od, asked, budget]);

  const seeAll = () => {
    window.dispatchEvent(new CustomEvent<HeroPick>(HERO_EVENT, { detail: { od, angle: asked, budget } }));
    document.getElementById("compare-table")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const chip = (on: boolean) =>
    `min-h-[44px] rounded-md border-2 border-stone-900 px-0 text-base sm:px-3.5 font-bold tabular-nums transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-stone-900 ${on ? "bg-stone-900 text-white" : "bg-transparent text-stone-900 hover:bg-stone-900/10"}`;

  return (
    <section className="relative -mt-8 overflow-hidden bg-orange-500 text-stone-900" style={{ marginInline: "calc(50% - 50vw)" }}>
      <div className="mx-auto grid max-w-6xl items-center gap-x-10 px-6 pb-8 pt-8 lg:grid-cols-[1.02fr_1fr] lg:pb-10 lg:pt-10">
        <div>
          <h1 className={`${display.className} text-[3.4rem] leading-[0.9] sm:text-7xl lg:text-[5.6rem]`}>
            Bend this.<br />See what can.
          </h1>
          <p className="mt-4 max-w-md text-lg font-medium leading-snug">
            {models.length} tube benders, scored on what their makers publish. Pick your tube and drag it to the angle you need.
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
            <div className="mt-1.5 grid grid-cols-4 gap-1.5 sm:flex">
              {BUDGETS.map((b) => (
                <button key={String(b)} type="button" aria-pressed={budget === b} onClick={() => setBudget(b)} className={chip(budget === b)}>{b == null ? "Any" : usd(b)}</button>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="mx-auto w-full max-w-md lg:max-w-none">
          <Tube od={od} angle={angle} onAngle={bend} live={live} />
          <label className="-mt-2 flex items-center gap-3 text-sm font-bold lg:-mt-6">
            Bend angle
            <input type="range" min={0} max={180} step={5} value={Math.round(angle / 5) * 5} onChange={(e) => bend(Number(e.target.value))} aria-valuetext={`${Math.round(angle)} degrees`} className="h-11 flex-1 accent-stone-900" />
            <span className={`${display.className} w-20 text-right text-4xl tabular-nums`}>{Math.round(angle)}°</span>
          </label>
        </div>

        <div className="mt-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="text-xl font-bold" aria-live="polite">
              {total === 0 ? "None of them can do that at this price." : `${total} of ${models.length} can do it.`}
              {best.length > 1 && <span className="font-medium"> Best from each maker:</span>}
            </p>
            {total > 0 && (
              <button type="button" onClick={seeAll} className="min-h-[44px] rounded-md bg-stone-900 px-5 text-base font-bold text-white hover:bg-stone-700 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-stone-900">
                {total === 1 ? "See it in the table" : `Compare all ${total}`}
              </button>
            )}
          </div>
          <ul className="mt-3 grid min-h-[76px] gap-2 sm:grid-cols-3">
            {best.map((m) => (
              <li key={m.slug}>
                <Link href={`/reviews/${m.slug}`} className="flex h-full items-center gap-3 rounded-md bg-white px-4 py-3 text-stone-900 hover:bg-orange-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-stone-900">
                  <span className={`${display.className} text-5xl leading-none tabular-nums`}>{m.score}</span>
                  <span className="min-w-0">
                    <span className="block font-bold leading-tight">{m.name}</span>
                    <span className="block text-sm text-stone-600">{m.price != null ? `from ${usd(m.price)}, ready to bend` : "no price published"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm font-medium">
            Scores are out of 100. Built by Joseph Gambino, a mechanical engineer who also owns RogueFab. <Link href="/about" className="underline underline-offset-2">How we keep that fair</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
