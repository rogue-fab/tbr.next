"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BANDS, steel } from "../lib/steel";

/** Share of the bend the tube loses when you let go, and how much its radius opens. For show: real tube varies. */
export const SPRING_ANGLE = 0.06;
export const SPRING_RADIUS = 0.03;
/** The furthest pull. It springs back to 180°. */
export const MAX_PULL = 191;
export const finished = (pull: number) => Math.round(pull * (1 - SPRING_ANGLE));

const CX = 372, CY = 268, R = 128, LEG = 190, PX_PER_INCH = 27;
const rad = (deg: number) => (deg * Math.PI) / 180;
const f = (n: number) => n.toFixed(2);

/** Straight in, round the die, straight out. `off` moves the line sideways: plus is the outside of the bend. */
function bendPath(angle: number, r: number, off: number, start = 0, leg = LEG) {
  const cy = CY - R + r, q = r + off, t = rad(angle);
  const x = CX + q * Math.sin(t), y = cy - q * Math.cos(t);
  return `M ${f(start)} ${f(cy - q)} L ${CX} ${f(cy - q)} A ${f(q)} ${f(q)} 0 ${angle > 180 ? 1 : 0} 1 ${f(x)} ${f(y)} L ${f(x + leg * Math.cos(t))} ${f(y + leg * Math.sin(t))}`;
}

export type TubeProps = {
  od: number;
  /** How far the tube is pulled, in degrees. */
  pull: number;
  /** 0 = held at the pull, 1 = sprung back. */
  spring: number;
  live: boolean;
  onPull: (deg: number) => void;
  onRelease: () => void;
};

export default function BendingTube({ od, pull, spring, live, onPull, onRelease }: TubeProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [held, setHeld] = useState(false);
  // Hidden extra: point at the gap between the die and the sprung-back tube and a link to /springback appears.
  const router = useRouter();
  const [found, setFound] = useState(false);
  const hide = useRef<ReturnType<typeof setTimeout>>();
  const wasShown = useRef(false);
  const show = () => { clearTimeout(hide.current); setFound(true); };
  const fade = () => { clearTimeout(hide.current); hide.current = setTimeout(() => setFound(false), 2500); };
  useEffect(() => () => clearTimeout(hide.current), []);
  const w = od * PX_PER_INCH, h = w / 2;
  const angle = pull * (1 - SPRING_ANGLE * spring), r = R * (1 + SPRING_RADIUS * spring);
  const cy = CY - R + r, t = rad(angle);
  // Where the tube leaves the die. Things on the outgoing leg are drawn from here: +x along the tube, +y toward the die.
  const leg = `translate(${f(CX + r * Math.sin(t))} ${f(cy - r * Math.cos(t))}) rotate(${f(angle)})`;
  const dieLeg = `translate(${f(CX + R * Math.sin(t))} ${f(CY - R * Math.cos(t))}) rotate(${f(angle)})`;
  const dieR = R - h;
  const endX = w * 0.17;

  // The arrow follows the path the tube's end takes around the die.
  const reach = Math.hypot(LEG, r) + 4, a0 = Math.atan2(-r, LEG);
  const on = (a: number, q = reach): [number, number] => [q * Math.cos(a), r + q * Math.sin(a)];
  const from = a0 - (h + 34) / reach, to = a0 + (h + 40) / reach;
  const [ax, ay] = on(from), [bx, by] = on(to), [tipX, tipY] = on(to + 27 / reach), [inX, inY] = on(to - 2 / reach, reach - 19), [outX, outY] = on(to - 2 / reach, reach + 19);
  const arc = `M ${f(ax)} ${f(ay)} A ${f(reach)} ${f(reach)} 0 0 1 ${f(bx)} ${f(by)}`;
  const head = `M ${f(tipX)} ${f(tipY)} L ${f(inX)} ${f(inY)} L ${f(outX)} ${f(outY)} Z`;

  const drag = (e: React.PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const dx = p.x - CX, dy = p.y - CY, dist = Math.max(Math.hypot(dx, dy), R + 1);
    // The grip sits out on the straight leg, so take off the lead that the leg adds.
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI - (Math.acos(R / dist) * 180) / Math.PI;
    if (deg < -80) deg += 360;
    onPull(Math.round(Math.max(0, Math.min(MAX_PULL, deg))));
  };
  const settled = live && !held && spring === 1 && pull >= 30;
  const gapAt = (deg: number, q: number) => `${f(CX + q * Math.sin(rad(deg)))} ${f(CY - q * Math.cos(rad(deg)))}`;
  const gapR = dieR + 4, gapArc = `M ${gapAt(angle * 0.3, gapR)} A ${f(gapR)} ${f(gapR)} 0 0 1 ${gapAt(angle, gapR)}`;
  // The gap as it really looks: nothing at the start of the bend, widest where the tube leaves. Drawn a bit wider so it shows.
  const gapShape = () => {
    const d = r - R, n = 24, near: string[] = [], far: string[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (angle * i) / n, c = -d * Math.cos(rad(a));
      const gap = c + Math.sqrt(c * c - d * d + (r - h) ** 2) - dieR;
      near.push(gapAt(a, dieR - gap * 0.35));
      far.push(gapAt(a, dieR + gap * 1.35));
    }
    return `M ${near.join(" L ")} L ${far.reverse().join(" L ")} Z`;
  };
  const drop = () => { if (held) { setHeld(false); onRelease(); } };

  return (
    <div className="relative">
    <svg
      ref={svg} viewBox="0 0 640 540" className="block h-auto w-full select-none overflow-visible" aria-hidden="true"
      onPointerMove={(e) => held && drag(e)} onPointerUp={drop} onPointerCancel={drop}
    >
      <defs>
        <radialGradient id="bt-die" cx="0.38" cy="0.3" r="0.8"><stop offset="0" stopColor="var(--hb-die1)" /><stop offset="0.55" stopColor="var(--hb-die2)" /><stop offset="1" stopColor="var(--hb-die3)" /></radialGradient>
        <linearGradient id="bt-strap" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--hb-out)" /><stop offset="0.35" stopColor="#78716c" /><stop offset="0.6" stopColor="#44403c" /><stop offset="1" stopColor="var(--hb-out)" /></linearGradient>
        <linearGradient id="bt-bore" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0c0a09" /><stop offset="1" stopColor="#57534e" /></linearGradient>
      </defs>

      {/* frame plate from the die's center pin to the pressure die */}
      <path d={`M ${CX} ${CY} L ${CX - 74} ${CY - R + 4}`} stroke="var(--hb-part)" strokeWidth="50" strokeLinecap="round" />

      {/* round die, with the block the tube is clamped to */}
      <g transform={dieLeg}><rect x={-26} y={h - 6} width="96" height={Math.max(30, dieR * 0.55)} rx="5" fill="var(--hb-part)" /></g>
      <g transform={`rotate(${f(angle)} ${CX} ${CY})`}>
        <circle cx={CX} cy={CY} r={dieR} fill="url(#bt-die)" stroke="var(--hb-line)" strokeWidth="2" />
        <circle cx={CX} cy={CY} r={dieR - 6} fill="none" stroke="#a8a29e" strokeOpacity="0.45" strokeWidth="1.5" />
        {/* degree marks on the die, read at the fixed pointer */}
        {Array.from({ length: 21 }, (_, i) => i * 10).map((g) => {
          const big = g % 30 === 0;
          return (
            <g key={g} transform={`rotate(${-90 - g} ${CX} ${CY})`}>
              <line x1={CX} x2={CX} y1={CY - dieR + 8} y2={CY - dieR + (big ? 18 : 13)} stroke="#fafaf9" strokeWidth={big ? 2.5 : 1.5} />
              {big && <text x={CX} y={CY - dieR + 31} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fafaf9">{g}</text>}
            </g>
          );
        })}
        <path d={Array.from({ length: 6 }, (_, i) => `${i ? "L" : "M"} ${f(CX + 21 * Math.cos(rad(60 * i)))} ${f(CY + 21 * Math.sin(rad(60 * i)))}`).join(" ") + " Z"} fill="#a8a29e" stroke="var(--hb-out)" strokeWidth="2" />
        <circle cx={CX} cy={CY} r="10" fill="#57534e" />
      </g>
      <path d={`M ${f(CX - dieR - 3)} ${CY} l -17 -9 v 18 Z`} fill="var(--hb-accent)" stroke="var(--hb-out)" strokeWidth="2.5" strokeLinejoin="round" />

      {/* where the tube was before it sprang back */}
      {spring > 0 && pull > 0 && [h, -h].map((off) => (
        <path key={off} d={bendPath(pull, R, off, CX)} fill="none" stroke="var(--hb-ink)" strokeWidth="2.5" strokeDasharray="7 7" opacity={0.55 * Math.min(1, spring)} />
      ))}

      {/* tube */}
      <path d={bendPath(angle, r, 0, 4 + endX)} transform="translate(5 8)" fill="none" stroke="var(--hb-out)" strokeOpacity="0.2" strokeWidth={w} />
      <ellipse cx={4 + endX} cy={cy - r} rx={endX + 1.5} ry={h + 1.5} fill="var(--hb-out)" />
      <path d={bendPath(angle, r, 0, 4 + endX)} fill="none" stroke="var(--hb-out)" strokeWidth={w + 3} />
      {Array.from({ length: BANDS }, (_, i) => {
        const n = ((i + 0.5) / BANDS) * 2 - 1;
        return <path key={i} data-band="" d={bendPath(angle, r, n * h, 4 + endX * (1 - Math.sqrt(1 - n * n)))} fill="none" stroke={steel(n)} strokeWidth={w / BANDS + 0.9} />;
      })}
      <g transform={leg}>
        <ellipse cx={LEG} cy="0" rx={endX} ry={h + 1} fill="#d6d3d1" stroke="var(--hb-out)" strokeWidth="1.5" />
        <ellipse cx={LEG + 0.5} cy="0" rx={endX - 2.5} ry={h - 4} fill="url(#bt-bore)" />
      </g>

      {/* pressure die */}
      <rect x={CX - 118} y={CY - R - h - 34} width="112" height="31" rx="4" fill="var(--hb-part)" />

      {/* U-strap clamp and its bolt */}
      <g transform={leg}>
        <rect x="31" y={-h - 25} width="16" height="18" rx="2" fill="#a8a29e" stroke="var(--hb-out)" strokeWidth="2" />
        <rect x="22" y={-h - 9} width="34" height={w + 24} rx="6" fill="url(#bt-strap)" stroke="var(--hb-out)" strokeWidth="2" />
        <circle cx="39" cy={h + 7} r="4.5" fill="#d6d3d1" stroke="var(--hb-out)" strokeWidth="1.5" />
      </g>

      {/* grip */}
      <g data-grip="" transform={leg} style={{ cursor: held ? "grabbing" : "grab", touchAction: "none" }}
        onPointerDown={(e) => { svg.current?.setPointerCapture(e.pointerId); setHeld(true); }}>
        <rect x={62} y={-Math.max(h, 28) - 34} width={LEG - 10} height={Math.max(w, 56) + 96} fill="transparent" />
        {live && (
          <g strokeLinejoin="round" strokeLinecap="round" transform="translate(22 0)">
            <path d={arc} fill="none" stroke="var(--hb-out)" strokeWidth="19" /><path d={head} fill="var(--hb-out)" stroke="var(--hb-out)" strokeWidth="8" />
            <path d={arc} fill="none" stroke="var(--hb-accent)" strokeWidth="11" /><path d={head} fill="var(--hb-accent)" />
          </g>
        )}
      </g>

      {spring > 0 && pull > 0 && (
        <g textAnchor="end" fill="var(--hb-ink)" fontWeight="800" opacity={Math.min(1, spring)}>
          <text x="640" y="30" fontSize="27">Spring back!</text>
          <text x="640" y="58" fontSize="23">{Math.round(pull)}° → {finished(pull)}°</text>
        </g>
      )}

      {/* the gap itself: a mouse click goes to the page, a tap shows the link first */}
      {settled && (
        <g data-gap="" className="cursor-pointer" onPointerEnter={() => { wasShown.current = found; show(); }} onPointerLeave={fade}
          onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType === "mouse" || wasShown.current) router.push("/springback#found"); }}>
          <path d={gapArc} fill="none" stroke="transparent" strokeWidth="30" pointerEvents="stroke" />
          {found && <path data-gap-shape="" d={gapShape()} fill="var(--hb-accent)" pointerEvents="none" />}
        </g>
      )}
    </svg>
    {settled && (
      <Link href="/springback#found" prefetch={false} data-gap-link="" onPointerEnter={show} onPointerLeave={fade} onFocus={show} onBlur={fade}
        className={`absolute flex min-h-[44px] w-max -translate-x-1/2 -translate-y-1/2 items-center rounded-md border-2 border-[color:var(--hb-out)] bg-[var(--hb-accent)] px-2 text-xs font-bold sm:px-3 sm:text-sm text-[#0f2530] transition-opacity focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-edge)] ${found ? "opacity-100" : "pointer-events-none opacity-0"}`}
        style={{ left: `${(CX / 640) * 100}%`, top: `${(CY / 540) * 100}%` }}>
        What&apos;s this gap?
      </Link>
    )}
    </div>
  );
}
