"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { parseIds, slugOf } from "../lib/ids";
import ShareLink from "./ShareLink";

export type CompareRow = { id: string; slug: string; name: string; score: number | null; price: string; power: string; od: string; mandrel: string; sBend: string };

const TD = "border-b p-2";

export function Table({ rows, outOf }: { rows: CompareRow[]; outOf: number }) {
  return (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full min-w-[640px] border text-sm">
        <thead>
          <tr className="bg-muted/30">
            {["Name", "Score", "Price range (min–max)", "Power", "Max diameter", "Available mandrel bending", "S-bend"].map((h) => <th key={h} scope="col" className={`${TD} text-left`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="odd:bg-background even:bg-muted/10">
              <td className={`${TD} font-medium`}><Link href={`/reviews/${r.slug}`} className="underline hover:no-underline">{r.name}</Link></td>
              <td className={TD}>{r.score != null ? `${r.score} / ${outOf}` : "—"}</td>
              <td className={TD}>{r.price}</td>
              <td className={TD}>{r.power}</td>
              <td className={TD}>{r.od}</td>
              <td className={TD}>{r.mandrel}</td>
              <td className={TD}>{r.sBend}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every bender, or only the ones named in ?ids= (an id, or a name from an older link). */
export default function CompareTable({ rows, outOf }: { rows: CompareRow[]; outOf: number }) {
  const wanted = parseIds(useSearchParams().get("ids") ?? undefined).map(slugOf);
  const shown = wanted.length
    ? wanted.map((w) => rows.find((r) => [r.id, r.slug, r.name].some((k) => slugOf(k) === w))).filter((r, i, a): r is CompareRow => !!r && a.indexOf(r) === i)
    : rows;
  if (!shown.length) {
    return <p className="text-sm text-muted-foreground">None of those models are published yet. <Link className="underline" href="/compare">Compare all published models</Link>.</p>;
  }
  return (
    <>
      <Table rows={shown} outOf={outOf} />
      <ShareLink relativeHref={`/compare?ids=${shown.map((r) => r.id).join(",")}`} />
    </>
  );
}
