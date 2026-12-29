"use client";

import { useEffect, useRef, useState } from "react";
import { BANDS, steel } from "../lib/steel";

type Kind = "angle" | "radius";
const CX = 150, CY = 225, R = 110, W = 42, H = W / 2, LEG = 125, DIE = R - H;
/** angle: 100° held, 90° after. radius: 6.00" held, 6.18" after, drawn as 15% so it shows. */
const HELD = { angle: 100, radius: 90 }, GROW = 0.03, DRAWN = 5;
const BEND = 1300, HOLD = 650, SPRING = 1500, TOTAL = BEND + HOLD + SPRING;
const rad = (d: number) => (d * Math.PI) / 180;
const n2 = (n: number) => n.toFixed(2);

function line(angle: number, r: number, off: number, start = 0) {
  const t = rad(angle), cy = CY - R + r, q = r + off, x = CX + q * Math.sin(t), y = cy - q * Math.cos(t);
  return `M ${start} ${n2(cy - q)} L ${CX} ${n2(cy - q)} A ${n2(q)} ${n2(q)} 0 0 1 ${n2(x)} ${n2(y)} L ${n2(x + LEG * Math.cos(t))} ${n2(y + LEG * Math.sin(t))}`;
}

/** What the picture looks like `ms` into the animation. */
function frame(kind: Kind, ms: number) {
  const a = Math.min(1, ms / BEND), k = Math.max(0, Math.min(1, (ms - BEND - HOLD) / SPRING));
  const spring = k === 0 ? 0 : k === 1 ? 1 : 1 - Math.exp(-5 * k) * Math.cos(21 * k);
  const pull = HELD[kind] * (a < 0.5 ? 2 * a * a : 1 - 2 * (1 - a) * (1 - a));
  return { angle: kind === "angle" ? pull - 10 * spring : pull, r: kind === "radius" ? R * (1 + GROW * DRAWN * spring) : R, spring, open: Math.min(1, k * 5), stage: ms < BEND ? 0 : k === 0 ? 1 : 2 };
}

function Demo({ kind, wait }: { kind: Kind; wait: number }) {
  // Starts on the finished picture, so it still makes sense without scripts or motion.
  const [ms, setMs] = useState(TOTAL);
  const box = useRef<HTMLElement>(null);
  const raf = useRef(0);
  const play = () => {
    cancelAnimationFrame(raf.current);
    let t0 = 0;
    const step = (now: number) => {
      t0 ||= now;
      setMs(Math.min(TOTAL, now - t0));
      if (now - t0 < TOTAL) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  // Plays once by itself: after the whole page has loaded, when the drawing is on screen.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout>, seen: IntersectionObserver | undefined;
    const arm = () => {
      seen = new IntersectionObserver((e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        seen?.disconnect();
        // Side by side, the second one waits for the first.
        timer = setTimeout(play, 300 + (window.matchMedia("(min-width: 640px)").matches ? wait : 0));
      }, { threshold: 0.6 });
      if (box.current) seen.observe(box.current);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    return () => { window.removeEventListener("load", arm); seen?.disconnect(); clearTimeout(timer); cancelAnimationFrame(raf.current); };
  }, [wait]);

  const isAngle = kind === "angle", { angle, r, spring, open, stage } = frame(kind, ms);
  const cy = CY - R + r, t = rad(angle), ink = isAngle ? "var(--hb-ink)" : "#eaf3f6";
  const leg = `translate(${n2(CX + r * Math.sin(t))} ${n2(cy - r * Math.cos(t))}) rotate(${n2(angle)})`;
  const at = (deg: number, q: number, y0: number) => `${n2(CX + q * Math.sin(rad(deg)))} ${n2(y0 - q * Math.cos(rad(deg)))}`;
  const big = isAngle ? `${Math.round(angle)}°` : `${(6 * (1 + GROW * spring)).toFixed(2)}"`;
  const done = ms >= TOTAL;
  const words = isAngle ? ["Bending to 100°", "Held at 100°", "Let go: back to 90°"] : ["Bending on a 6\" die", "Held: 6\" radius", "Let go: 6.18\" radius"];

  return (
    <figure ref={box} data-demo={kind} data-done={done} className={`overflow-hidden rounded-lg ${isAngle ? "bg-[var(--hb-bg)] text-[color:var(--hb-ink)]" : "bg-[var(--hb-bg2)] text-[#eaf3f6]"}`}>
      <figcaption className="px-4 pt-4">
        <h2 className="text-xl font-bold leading-tight">{isAngle ? "Springback" : "Radial spring"}</h2>
        <p className="text-sm font-medium">{isAngle ? "The angle opens up." : "The curve itself gets bigger."}</p>
      </figcaption>
      <svg viewBox="0 0 400 400" className="block w-full" role="img" aria-label={isAngle ? "A tube is bent to 100 degrees and springs back to 90 when released" : "A tube is bent on a 6 inch die. When released its radius grows to 6.18 inches and a gap opens at the die"}>
        <text x="384" y="62" textAnchor="end" fontSize="58" fontWeight="800" fill={ink} style={{ fontVariantNumeric: "tabular-nums" }}>{big}</text>
        <text x="16" y="386" fontSize="19" fontWeight="700" fill={ink} data-stage="">{words[stage]}</text>

        {/* die: turns with the tube while it's bending */}
        <g transform={`rotate(${n2(stage === 0 ? angle : HELD[kind])} ${CX} ${CY})`}>
          <circle cx={CX} cy={CY} r={DIE} fill={isAngle ? "var(--hb-part)" : "var(--hb-accent)"} />
          <circle cx={CX} cy={CY} r={DIE - 9} fill="none" stroke={isAngle ? "var(--hb-line)" : "#0f2530"} strokeWidth="2" />
          {[45, 135, 225, 315].map((d) => <circle key={d} cx={CX + 52 * Math.cos(rad(d))} cy={CY + 52 * Math.sin(rad(d))} r="11" fill={isAngle ? "var(--hb-accent)" : "#0f2530"} />)}
          <circle cx={CX} cy={CY} r="14" fill="#d6d3d1" stroke="var(--hb-out)" strokeWidth="3" />
        </g>

        {/* the gap that opened */}
        {!isAngle && spring > 0 && <path data-gap-fill="" d={`M ${at(0, r - H, cy)} A ${n2(r - H)} ${n2(r - H)} 0 0 1 ${at(angle, r - H, cy)} L ${at(angle, DIE, CY)} A ${DIE} ${DIE} 0 0 0 ${at(0, DIE, CY)} Z`} fill="#fff" />}

        {/* tube */}
        <path d={line(angle, r, 0)} fill="none" stroke="var(--hb-out)" strokeWidth={W + 4} />
        {Array.from({ length: BANDS }, (_, i) => {
          const n = ((i + 0.5) / BANDS) * 2 - 1;
          return <path key={i} d={line(angle, r, n * H)} fill="none" stroke={steel(n)} strokeWidth={W / BANDS + 0.9} />;
        })}
        <g transform={leg}><ellipse cx={LEG} cy="0" rx="8" ry={H + 1} fill="#d6d3d1" stroke="var(--hb-out)" strokeWidth="1.5" /><ellipse cx={LEG} cy="0" rx="5" ry={H - 4} fill="#152b35" /></g>

        {/* where it was while held */}
        {stage === 2 && [H, -H].map((off) => <path key={off} d={line(HELD[kind], R, off)} fill="none" stroke={isAngle ? "var(--hb-ink)" : "var(--hb-accent)"} strokeWidth="2.5" strokeDasharray="7 6" />)}

        {/* radius line */}
        {!isAngle && stage > 0 && <g stroke="var(--hb-out)" strokeWidth="3"><path d={`M ${CX} ${n2(cy)} L ${at(45, r, cy)}`} /><circle cx={CX + r * Math.SQRT1_2} cy={cy - r * Math.SQRT1_2} r="6" fill="#fff" /></g>}

        {/* clamp: comes off when you let go */}
        <g transform={leg} opacity={1 - open}><rect x="14" y={-H - 9 - 34 * open} width="34" height={W + 18} rx="6" fill="var(--hb-part)" stroke={isAngle ? "var(--hb-line)" : "#8fb0bc"} strokeWidth="2.5" /></g>
        <rect x="42" y={CY - R - H - 27 - 14 * open} width="104" height="24" rx="4" fill="var(--hb-part)" stroke={isAngle ? "var(--hb-line)" : "#8fb0bc"} strokeWidth="2.5" />
      </svg>
      <div className="flex items-center justify-between gap-3 px-4 pb-4">
        <p className="text-sm">{isAngle ? "Shown at 10°, within JMR's range for stainless." : `Example growth: 3%, from 6" to 6.18". The drawing stretches it to ${Math.round(GROW * DRAWN * 100)}% so you can see it.`}</p>
        <button type="button" onClick={play} aria-label={`Play ${isAngle ? "springback" : "radial spring"} again`} className={`min-h-[44px] shrink-0 rounded-md px-4 text-sm font-bold focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-current ${isAngle ? "bg-[var(--hb-btn)] text-[color:var(--hb-btn-ink)] hover:bg-[var(--hb-btn-hover)]" : "bg-[var(--hb-accent)] text-[#0f2530] hover:bg-[#ffdd66]"}`}>Play again</button>
      </div>
    </figure>
  );
}

export default function SpringDemos() {
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      <Demo kind="angle" wait={0} />
      <Demo kind="radius" wait={TOTAL + 300} />
    </div>
  );
}
