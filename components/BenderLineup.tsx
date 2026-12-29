import Link from "next/link";
import { canBend, type HeroModel } from "../lib/heroPick";

/** Every bender as a bar, tallest score first. A bar drops when that machine can't make the bend you've set. */
export default function BenderLineup({ models, od, angle, budget }: { models: HeroModel[]; od: number; angle: number; budget: number | null }) {
  const all = [...models].sort((a, b) => b.score - a.score);
  return (
    <div className="mb-6">
      <p className="text-sm font-bold">All {models.length}, by score. A bar drops when that bender can&apos;t make your bend.</p>
      <ul className="mt-2 flex h-28 items-end gap-1 sm:h-32 sm:gap-1.5">
        {all.map((m) => {
          const ok = canBend(m, { od, angle, budget });
          return (
            <li key={m.slug} data-bar={ok ? "on" : "off"} className="group relative h-full flex-1">
              <Link href={`/reviews/${m.slug}`} aria-label={`${m.name}, score ${m.score}, ${ok ? "can" : "can't"} make this bend`} className="flex h-full items-end rounded-sm focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-edge)]">
                <span className={`flex h-full w-full origin-bottom items-start justify-center rounded-sm pt-1 text-xs font-bold tabular-nums transition-[transform,opacity] duration-500 ease-out ${ok ? "bg-[var(--hb-btn)] text-[color:var(--hb-btn-ink)] group-hover:bg-[var(--hb-btn-hover)]" : "bg-[var(--hb-edge)] text-transparent opacity-40"}`} style={ok ? { height: `${m.score}%` } : { height: `${m.score}%`, transform: "scaleY(0.1)" }}>{m.score}</span>
              </Link>
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max max-w-[11rem] -translate-x-1/2 rounded-md bg-[var(--hb-ink)] px-2 py-1 text-center text-xs font-bold text-[color:var(--hb-bg)] group-focus-within:block group-hover:sm:block">{m.name}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
