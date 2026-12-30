"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import BendingTube, { MAX_PULL, SPRING_ANGLE, SPRING_RADIUS, finished, type TubeProps } from "./BendingTube";
import { BLEED, HEAT_N, HEAT_STEP, LEG, LIP, LIP_Z, createBend3D, project, unproject, type Engine, type Scene } from "../lib/bend3d";

/** One fixed view, from a little to the right. The picture only moves when the tube does. */
const CAM = { yaw: 0.3, pitch: -0.17 };
/** How fast the fresh-bend color fades, in milliseconds. */
const COOL = 650;
const pc = (n: number) => `${n * 100}%`;
const FRAME = {
  left: pc(-BLEED.left), top: pc(-BLEED.top), width: pc(1 + BLEED.left + BLEED.right), height: pc(1 + BLEED.top + BLEED.bottom),
  maskImage: "linear-gradient(to right, transparent, #000 9%, #000 88%, transparent), linear-gradient(to bottom, #000 86%, transparent)", maskComposite: "intersect",
  WebkitMaskImage: "linear-gradient(to right, transparent, #000 9%, #000 88%, transparent), linear-gradient(to bottom, #000 86%, transparent)", WebkitMaskComposite: "source-in",
} as React.CSSProperties;
const rad = (d: number) => (d * Math.PI) / 180;
const pts = (a: [number, number][]) => a.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** The bender in 3D. Shows the flat drawing until the 3D one is ready, and keeps it on devices that can't run 3D well. */
export default function Bend3D(props: TubeProps) {
  const { od, pull, spring, live, onPull, onRelease } = props;
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), engine = useRef<Engine>();
  const [mode, setMode] = useState<"loading" | "on" | "off">("loading");
  const [held, setHeld] = useState(false);
  const [found, setFound] = useState(false);
  const wasShown = useRef(false), hide = useRef<ReturnType<typeof setTimeout>>();
  const router = useRouter(), dark = useTheme().resolvedTheme === "dark";
  const forced = useRef(false);
  const heat = useRef(new Float32Array(HEAT_N)), bentTo = useRef(0);

  const h = (od * 27) / 2 / 128, angle = pull * (1 - SPRING_ANGLE * spring), r = 1 + SPRING_RADIUS * spring;
  const scene: Scene = { h, angle, r, heat: heat.current, pull, ...CAM, dark, arrow: live };
  const latest = useRef(scene); latest.current = scene;

  // Set up after the page has loaded and the browser is idle, so it never slows the first view.
  useEffect(() => {
    let gone = false;
    forced.current = new URLSearchParams(location.search).has("force3d");
    const start = () => createBend3D(canvas.current!, forced.current).then((e) => {
      if (gone) return e.dispose();
      engine.current = e;
      setMode("on");
    }).catch((e) => { if (!gone) { console.info("3D bender off:", e instanceof Error ? e.message : e); setMode("off"); } });
    const idle = () => ("requestIdleCallback" in window ? window.requestIdleCallback(() => !gone && start(), { timeout: 1500 }) : setTimeout(() => !gone && start(), 300));
    if (document.readyState === "complete") idle(); else window.addEventListener("load", idle, { once: true });
    return () => { gone = true; window.removeEventListener("load", idle); clearTimeout(hide.current); engine.current?.dispose(); engine.current = undefined; };
  }, []);

  // Draw only when something changes: quick and a little softer while moving, sharp once it's still.
  const speed = useRef({ scale: 1, last: 0, slow: 0, seen: 0 }), sharp = useRef<ReturnType<typeof setTimeout>>();
  const settle = () => {
    clearTimeout(sharp.current);
    sharp.current = setTimeout(() => engine.current?.draw(latest.current, speed.current.scale < 0.6 ? Math.min(2, window.devicePixelRatio || 1) : 2), 140);
  };
  const key = [h, angle, r, pull, dark, live].join();
  const loop = useRef(0), stale = useRef(false);
  useEffect(() => {
    if (mode !== "on") return;
    stale.current = true;
    if (loop.current) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = (now: number) => {
      const s = speed.current, dt = now - s.last, dpr = Math.min(2, window.devicePixelRatio || 1); s.last = now;
      if (dt < 400 && !forced.current && ++s.seen > 4) {
        s.slow = s.slow * 0.8 + dt * 0.2;
        if (s.slow > 28 && s.scale > 0.4) { s.scale *= 0.85; s.slow = 16; s.seen = 0; }
        else if (s.slow > 70 && s.seen > 15) { loop.current = 0; setMode("off"); return; }
      }
      // Tube that has just gone round the die gets the full color. Everything already bent fades.
      const c = heat.current, to = latest.current.pull, fade = Math.exp(-Math.min(dt, 100) / COOL);
      let warm = false;
      for (let i = 0; i < HEAT_N; i++) {
        const fresh = to > bentTo.current && i * HEAT_STEP >= bentTo.current && i * HEAT_STEP < to + HEAT_STEP;
        c[i] = calm || i * HEAT_STEP >= to + HEAT_STEP ? 0 : fresh ? 1 : c[i]! * fade;
        if (c[i]! < 0.01) c[i] = 0; else warm = true;
      }
      bentTo.current = to; stale.current = false;
      engine.current?.draw(latest.current, s.scale * Math.min(1.25, dpr));
      settle();
      loop.current = warm || stale.current ? requestAnimationFrame(frame) : 0;
    };
    loop.current = requestAnimationFrame(frame);
  }, [mode, key]);
  useEffect(() => () => { cancelAnimationFrame(loop.current); loop.current = 0; }, []);
  useEffect(() => () => clearTimeout(sharp.current), []);
  useEffect(() => {
    if (mode !== "on" || !canvas.current) return;
    const o = new ResizeObserver(() => { engine.current?.draw(latest.current, 1); settle(); }); o.observe(canvas.current); return () => o.disconnect();
  }, [mode]);

  if (mode === "off") return <BendingTube {...props} />;

  const P = (x: number, y: number, z = 0) => project([x, y, z], CAM.yaw, CAM.pitch);
  const t = rad(angle), leg = (u: number, s: number) => P(r * Math.sin(t) + u * Math.cos(t) + s * Math.sin(t), 1 - r + r * Math.cos(t) - u * Math.sin(t) + s * Math.cos(t));
  const rim = 1 - h * LIP, z = h * LIP_Z;
  // Gap between the die's edge and the tube, measured straight out from the die's center.
  const gap = (a: number) => { const d = r - 1, c = -d * Math.cos(rad(a)); return c + Math.sqrt(Math.max(0, c * c - d * d + (r - 1 + rim) ** 2)) - rim; };
  const ring = (from: number, q: (a: number) => number) => Array.from({ length: 25 }, (_, i) => { const a = from + ((angle - from) * i) / 24; return P(q(a) * Math.sin(rad(a)), q(a) * Math.cos(rad(a)), z); });
  const settled = live && !held && spring === 1 && pull >= 30;
  const show = () => { clearTimeout(hide.current); setFound(true); }, fade = () => { clearTimeout(hide.current); hide.current = setTimeout(() => setFound(false), 2500); };
  const drag = (e: React.PointerEvent) => {
    const b = box.current!.getBoundingClientRect(), [x, y] = unproject(((e.clientX - b.x) / b.width) * 640, ((e.clientY - b.y) / b.height) * 540, CAM.yaw, CAM.pitch);
    let deg = (Math.atan2(x, y) - Math.acos(1 / Math.max(1.01, Math.hypot(x, y)))) * (180 / Math.PI);
    if (deg < -80) deg += 360;
    onPull(Math.round(Math.max(0, Math.min(MAX_PULL, deg))));
  };
  const drop = () => { if (held) { setHeld(false); onRelease(); } };
  const [lx, ly] = P(0, 0, z);

  return (
    <div ref={box} data-mode={mode} className="relative" style={{ aspectRatio: "640 / 540" }}>
      {mode === "loading" && <BendingTube {...props} />}
      <canvas ref={canvas} aria-hidden="true" style={FRAME} className={`pointer-events-none absolute max-w-none transition-opacity duration-500 ${mode === "on" ? "opacity-100" : "opacity-0"}`} />
      {mode === "on" && (
        <svg viewBox="0 0 640 540" aria-hidden="true" className="absolute inset-0 h-full w-full select-none overflow-visible" onPointerMove={(e) => held && drag(e)} onPointerUp={drop} onPointerCancel={drop}>
          <polygon points={pts([P(-1.02 + h * 0.7, 0, z), P(-1.2 + h * 0.7, 0.07, z), P(-1.2 + h * 0.7, -0.07, z)])} fill="var(--hb-accent)" stroke="var(--hb-out)" strokeWidth="2" strokeLinejoin="round" />
          <polygon data-grip="" points={pts([leg(0.5, h + 0.2), leg(LEG + 0.5, h + 0.45), leg(LEG + 0.5, -h - 0.5), leg(0.5, -h - 0.15)])} fill="transparent" style={{ cursor: held ? "grabbing" : "grab", touchAction: "none" }}
            onPointerDown={(e) => { (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId); setHeld(true); }} />
          {settled && (
            <g data-gap="" className="cursor-pointer" onPointerEnter={() => { wasShown.current = found; show(); }} onPointerLeave={fade}
              onClick={(e) => { if ((e.nativeEvent as PointerEvent).pointerType === "mouse" || wasShown.current) router.push("/springback#found"); }}>
              <polyline points={pts(ring(angle * 0.3, () => rim))} fill="none" stroke="transparent" strokeWidth="30" pointerEvents="stroke" />
              {found && <polygon data-gap-shape="" points={pts([...ring(0, (a) => rim - gap(a) * 0.35), ...ring(0, (a) => rim + gap(a) * 1.35).reverse()])} fill="var(--hb-accent)" pointerEvents="none" />}
            </g>
          )}
          {spring > 0 && pull > 0 && (
            <g textAnchor="end" fill="var(--hb-ink)" fontWeight="800" opacity={Math.min(1, spring)}><text x="640" y="30" fontSize="27">Spring back!</text><text x="640" y="58" fontSize="23">{Math.round(pull)}° → {finished(pull)}°</text></g>
          )}
        </svg>
      )}
      {mode === "on" && settled && (
        <Link href="/springback#found" prefetch={false} data-gap-link="" onPointerEnter={show} onPointerLeave={fade} onFocus={show} onBlur={fade}
          className={`absolute flex min-h-[44px] w-max -translate-x-1/2 -translate-y-1/2 items-center rounded-md border-2 border-[color:var(--hb-out)] bg-[var(--hb-accent)] px-2 text-xs font-bold text-[#0f2530] transition-opacity focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-edge)] sm:px-3 sm:text-sm ${found ? "opacity-100" : "pointer-events-none opacity-0"}`}
          style={{ left: `${(lx / 640) * 100}%`, top: `${(ly / 540) * 100}%` }}>What&apos;s this gap?</Link>
      )}
    </div>
  );
}
