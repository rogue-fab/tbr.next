"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { MathKind, MathLine, MathSum } from "../../../lib/priceMath";
import { money, type PriceAuditItem, type PriceDecision, type PriceVerdict } from "../../../lib/priceAudit";
import { lineTotal, type PriceEnd, type PriceLine } from "../../../lib/priceBasis";
import { GENERAL, MAX_COMMENT, type CommentThread } from "../../../lib/priceComments";

type Row = PriceAuditItem & { key: string; verdict: PriceVerdict; reasons: string[]; decision: PriceDecision | null; outdated: boolean; mathProblem: boolean };
type Snap = { entry: number | null; score: number | null };
type Scan = { at: string; read: number; changed: string[]; onSale: string[]; failed: string[]; manual: string[]; store: string | null };
type Model = { id: string; name: string; slug: string; scan: Scan | null; lines: Record<PriceEnd, PriceLine[]>; dies: { diePriceMin: string | null; diePriceMax: string | null; leftOut: string[] } | null; items: Row[]; approved: number; before: Snap; after: Snap };
type Math = {
  id: string; key: string; productId: string; name: string; kind: MathKind; title: string; why: string; links: { label: string; url: string }[];
  canFix: boolean; edited: boolean; dismissed: { note?: string } | null; sums: MathSum[]; before: Snap; after: Snap | null;
};
type Data = { updatedAt: string; models: Model[]; math: Math[]; threads: CommentThread[] };
type Filter = "todo" | PriceVerdict | "all";

const LOOK: Record<PriceVerdict, { label: string; chip: string; edge: string; meaning: string }> = {
  risky: { label: "Risky", chip: "bg-red-100 text-red-800", edge: "bg-red-500", meaning: "Something contradicts this change. Open the page before you answer." },
  check: { label: "Needs a look", chip: "bg-amber-100 text-amber-900", edge: "bg-amber-400", meaning: "Nothing contradicts it, but some proof is missing." },
  trusted: { label: "Likely right", chip: "bg-emerald-100 text-emerald-800", edge: "bg-emerald-500", meaning: "The original price checks out and the new one has held for weeks." },
  unverified: { label: "Can't find it", chip: "bg-gray-200 text-gray-800", edge: "bg-gray-400", meaning: "The published price isn't on the page today." },
  confirmed: { label: "Unchanged", chip: "bg-sky-100 text-sky-800", edge: "bg-sky-400", meaning: "The page still shows the published price." },
};
const ORDER: PriceVerdict[] = ["risky", "check", "trusted", "unverified", "confirmed"];

const day = (s: string) => {
  const d = new Date(s.length === 10 ? s + "T12:00:00" : s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const needsAnswer = (r: Row) => !r.outdated && !r.mathProblem && !r.decision && r.verdict !== "confirmed";

function Step({ title, value, sub, tone }: { title: string; value: string; sub: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0 rounded-md bg-gray-50 px-3 py-2">
      <div className="text-xs text-gray-600">{title}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone === "bad" ? "text-red-700" : tone === "good" ? "text-emerald-700" : "text-gray-900"}`}>{value}</div>
      <div className="text-xs text-gray-600">{sub}</div>
    </div>
  );
}

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-[length:inherit] font-medium text-blue-700 underline underline-offset-2 hover:text-blue-900">{children}</a>
);

/** Pick one model and read its prices right now. */
function ScanBox({ models, busy, onScan }: { models: Model[]; busy: string | null; onScan: (m: Model) => void }) {
  const [id, setId] = useState(models[0]?.id ?? "");
  const m = models.find((x) => x.id === id);
  const s = m?.scan;
  const running = busy === "scan";
  return (
    <section aria-labelledby="scan-h" className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <h3 id="scan-h" className="text-sm font-semibold text-gray-900">Check one model now</h3>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="scan-model">Model</label>
        <select id="scan-model" value={id} disabled={running} onChange={(e) => setId(e.target.value)} className="min-h-[40px] w-full max-w-xs rounded-md border border-gray-400 bg-white px-3 text-base text-gray-900 sm:w-auto sm:text-sm">
          {models.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <button type="button" disabled={busy !== null || !m} onClick={() => m && onScan(m)} className="min-h-[40px] rounded-md bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-50">{running ? "Reading the pages…" : "Scan prices"}</button>
      </div>
      <p className="mt-2 max-w-3xl text-sm text-gray-600">Reads regular prices only. A sale price is noted and never used. Nothing on the live site changes.</p>
      {s && (
        <div className="mt-2 max-w-3xl space-y-1 text-sm text-gray-800">
          <p><strong>Last scan {new Date(s.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}:</strong> read {s.read} of {s.read + s.failed.length + s.manual.length} prices. {s.changed.length ? `Different from ours: ${s.changed.join("; ")}.` : s.read ? "All of those match ours." : ""}</p>
          {s.onSale.length > 0 && <p>On sale right now, not counted: {s.onSale.join("; ")}.</p>}
          {s.store && <p>The store has a cart discount running ({s.store}). We read the prices before it comes off.</p>}
          {s.failed.length > 0 && <p className="text-amber-900">Couldn&apos;t read, so left as they were: {s.failed.join(" ")}</p>}
          {s.manual.length > 0 && <p className="text-gray-600">Only the Monday check can read these: {s.manual.join("; ")}.</p>}
        </div>
      )}
    </section>
  );
}

/** The whole sum this price belongs to, so it's clear nothing required was dropped. Only the part under review is green. */
function InTotal({ r, lines }: { r: Row; lines: Record<PriceEnd, PriceLine[]> }) {
  const end: PriceEnd = r.fields.some((f) => f.endsWith("Min")) ? "Min" : "Max";
  const mine = r.fields[0].replace(/Price(Min|Max)$/, "");
  const changed = r.current.state === "changed" && r.current.value != null && !r.outdated;
  const now = lines[end];
  if (!now?.length) return null;
  const next = now.map((l) => (l.key === mine && changed ? { ...l, amount: r.current.value! } : l));
  return (
    <p className="mt-1 text-sm tabular-nums text-gray-500">
      {end === "Min" ? "Starting price: " : "Highest price: "}
      {next.map((l, n) => (
        <span key={l.key}>
          {n > 0 && " + "}
          <span className={l.key === mine ? "font-semibold text-emerald-700" : ""}>{l.label} {money(l.amount)}</span>
          {l.amount > 0 ? (l.required ? " (required)" : end === "Max" ? " (optional)" : " (not required)") : l.zero ? ` (${l.zero})` : l.required ? <span className="font-semibold text-red-700"> (required, but missing)</span> : ""}
        </span>
      ))}
      {" = "}<span className="font-semibold">{money(lineTotal(next))}</span>
      {changed && lineTotal(next) !== lineTotal(now) && <> (site shows {money(lineTotal(now))})</>}
    </p>
  );
}

type Talk = { threads: Map<string, CommentThread>; busy: boolean; save: (target: string, text: string) => Promise<boolean>; remove: (id: string) => void };

function Comments({ target, talk, label = "Comment", start = false }: { target: string; talk: Talk; label?: string; start?: boolean }) {
  const [open, setOpen] = useState(start);
  const [text, setText] = useState("");
  const list = talk.threads.get(target)?.comments ?? [];
  const lastReply = list.map((c) => c.from).lastIndexOf("claude");
  const field = useId();
  return (
    <div className="mt-3 max-w-3xl">
      {list.length > 0 && (
        <ul className="mb-2 space-y-2">
          {list.map((c, i) => (
            <li key={c.id} className={`rounded-md px-3 py-2 text-sm ${c.from === "claude" ? "ml-4 bg-sky-50 text-sky-950" : "bg-gray-100 text-gray-900"}`}>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-gray-600">
                <span className="font-semibold">{c.from === "claude" ? "Claude" : "You"}</span>{day(c.at)}
                {c.from === "owner" && i > lastReply && <button type="button" disabled={talk.busy} onClick={() => talk.remove(c.id)} className="min-h-[32px] px-1 text-xs underline">Remove</button>}
              </div>
              <p className="whitespace-pre-wrap break-words">{c.text}</p>
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <form onSubmit={async (e) => { e.preventDefault(); if (await talk.save(target, text)) { setText(""); if (!start) setOpen(false); } }}>
          <label className="sr-only" htmlFor={field}>Comment for Claude</label>
          <textarea id={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_COMMENT} rows={3} autoFocus={!start} placeholder="Tell Claude what's right, wrong or missing"
            className="w-full rounded-md border border-gray-400 bg-white px-3 py-2 text-base text-gray-900 placeholder:text-gray-500 sm:text-sm" />
          <div className="mt-1 flex items-center gap-2">
            <button type="submit" disabled={talk.busy || !text.trim()} className="min-h-[40px] rounded-md bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-50">Save comment</button>
            {!start && <button type="button" onClick={() => setOpen(false)} className="min-h-[40px] px-2 text-sm text-gray-600 underline">Cancel</button>}
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="min-h-[40px] text-sm font-medium text-gray-800 underline underline-offset-2">{list.length ? "Add to this" : label}</button>
      )}
    </div>
  );
}

function PriceRow({ r, model, busy, talk, onAnswer }: { r: Row; model: Model; busy: boolean; talk: Talk; onAnswer: (r: Row, a: "yes" | "no" | null, note?: string) => void }) {
  const [note, setNote] = useState("");
  const [noting, setNoting] = useState(false);
  const look = LOOK[r.verdict];
  const changed = r.current.state === "changed";
  const seen = r.release.observations.filter((o) => o.value != null);
  const btn = "min-h-[40px] rounded-md px-4 text-sm font-semibold disabled:opacity-50";

  return (
    <li className="relative py-4 pl-5 pr-4">
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${look.edge}`} />
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold text-gray-900">{r.label}</h4>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look.chip}`}>{look.label}</span>
      </div>

      <InTotal r={r} lines={model.lines} />
      {model.dies && r.fields[0].startsWith("die") && (
        <p className="mt-1 max-w-3xl text-sm text-gray-700">
          <strong>What this should cover:</strong> {model.dies[r.fields[0] as "diePriceMin" | "diePriceMax"]} <strong>Left out:</strong> {model.dies.leftOut.join("; ")}.
        </p>
      )}

      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <Step title="We published" value={money(r.published)} sub={<>recorded {day(r.publishedDate)}</>} />
        <Step
          title="The page showed back then"
          value={r.release.state === "unknown" ? "No proof" : r.release.value != null ? money(r.release.value) : "Not on it"}
          tone={r.release.state === "match" ? "good" : r.release.state === "mismatch" ? "bad" : undefined}
          sub={
            r.release.observations.length ? (
              <>copies from {r.release.observations.map((o, n) => <span key={o.date}>{n > 0 && ", "}{o.url ? <Out href={o.url}>{day(o.date)}</Out> : `${day(o.date)} (ours)`}</span>)}</>
            ) : "no dated copy found"
          }
        />
        <Step
          title="The page shows now"
          value={r.current.state === "not-found" || r.current.value == null ? "Not found" : money(r.current.value)}
          sub={<>{day(r.current.checkedAt)}, {r.current.streak === 1 ? "first check" : `${r.current.streak} checks in a row`}</>}
        />
      </div>

      {r.parts && (r.parts.length > 1 || (r.parts[0]?.qty ?? 1) > 1) && r.parts.every((p) => p.value != null) && (
        <p className="mt-2 text-sm tabular-nums text-gray-700">
          {r.parts.map((p, n) => <span key={p.name}>{n > 0 && " + "}{p.name} {(p.qty ?? 1) > 1 && `${p.qty} × `}{money(p.value!)}</span>)}
          {" = "}<strong>{money(Math.round(r.parts.reduce((t, p) => t + p.value! * (p.qty ?? 1), 0) * 100) / 100)}</strong>
        </p>
      )}
      {r.current.sale && <p className="mt-2 text-sm text-gray-700">On sale for {money(r.current.sale.price)} since at least {day(r.current.sale.since)}. Not counted.</p>}
      {r.reasons.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-gray-700">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
      )}
      {(r.release.note || r.current.note) && (
        <p className="mt-1 max-w-3xl text-sm text-gray-600">{[r.release.note, r.current.note].filter(Boolean).join(" ")}</p>
      )}
      {r.release.state === "mismatch" && seen.length > 1 && seen[0].value !== seen[seen.length - 1].value && (
        <p className="mt-1 text-sm text-gray-600">Dated copies: {seen.map((o) => `${money(o.value!)} on ${day(o.date)}`).join(", ")}.</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Out href={r.current.url}>Open the maker&apos;s page</Out>
        {r.mathProblem ? (
          <span className="font-medium text-violet-800">Part of a price math problem. Settle that first, at the top of this page.</span>
        ) : r.outdated ? (
          <span className="text-sm text-gray-600">You&apos;ve edited this price since the check. The next check will pick it up.</span>
        ) : r.verdict === "confirmed" ? null : r.decision ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className={r.decision.answer === "yes" ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
              {r.decision.answer === "yes" ? (changed ? `You approved ${money(r.decision.value)}` : "You confirmed our price") : changed ? "You rejected this change" : "You said our price is wrong"}
            </span>
            {r.decision.note && <span className="text-gray-600">({r.decision.note})</span>}
            <button type="button" disabled={busy} onClick={() => onAnswer(r, null)} className="min-h-[40px] px-2 text-gray-600 underline">Undo</button>
          </span>
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-gray-900">{changed ? `Is ${money(r.current.value!)} right?` : `Is ${money(r.published)} still right?`}</span>
            <button type="button" disabled={busy} onClick={() => onAnswer(r, "yes")} className={`${btn} ${r.verdict === "trusted" ? "bg-emerald-700 text-white hover:bg-emerald-800" : "border border-gray-400 bg-white text-gray-900 hover:bg-gray-50"}`}>Yes</button>
            <button type="button" disabled={busy} onClick={() => setNoting(true)} className={`${btn} border border-gray-400 bg-white text-gray-900 hover:bg-gray-50`}>No</button>
          </span>
        )}
      </div>
      {noting && !r.decision && (
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setNoting(false); onAnswer(r, "no", note); }}>
          <label className="sr-only" htmlFor={`note-${r.key}`}>What&apos;s wrong</label>
          <input id={`note-${r.key}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} autoFocus placeholder="What's wrong? Optional, e.g. that's the 90° die"
            className="min-h-[40px] w-full max-w-md rounded-md border border-gray-400 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-500" />
          <button type="submit" disabled={busy} className={`${btn} bg-gray-900 text-white`}>Save as No</button>
          <button type="button" onClick={() => setNoting(false)} className="min-h-[40px] px-2 text-sm text-gray-600 underline">Cancel</button>
        </form>
      )}
      <Comments target={r.key} talk={talk} />
    </li>
  );
}

const KIND: Record<MathKind, string> = {
  double: "Counted twice", extra: "Counts a part it doesn't need", missing: "Missing a part",
  "other-seller": "Uses another store's price", discount: "Maker sells the set for less", order: "Lowest is above highest",
};

function Sum({ title, parts, total, tone }: { title: string; parts: MathLine[]; total: number; tone: "wrong" | "right" }) {
  return (
    <div className="grid gap-x-3 sm:grid-cols-[5.5rem_1fr]">
      <span className="text-sm font-semibold text-gray-900">{title}</span>
      <span className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums text-gray-700">
        {parts.map((l, i) => (
          <span key={l.label} className="whitespace-nowrap">
            {i > 0 && <span aria-hidden className="mr-2 text-gray-500">+</span>}
            {l.label} <span className={l.wrong ? "font-semibold text-red-700 underline decoration-wavy underline-offset-4" : "text-gray-900"}>{money(l.amount)}</span>
          </span>
        ))}
        <span className={`whitespace-nowrap font-semibold ${tone === "wrong" ? "text-red-700" : "text-emerald-700"}`}>= {money(total)}</span>
      </span>
    </div>
  );
}

function MathCard({ m, busy, talk, onFix, onDismiss }: { m: Math; busy: boolean; talk: Talk; onFix: () => void; onDismiss: (d: boolean) => void }) {
  const [sure, setSure] = useState(false);
  const btn = "min-h-[40px] rounded-md px-4 text-sm font-semibold disabled:opacity-50";
  return (
    <li className="px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold text-gray-900">{m.name}</h4>
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900">{KIND[m.kind]}</span>
      </div>
      <p className="mt-1 text-sm font-medium text-gray-900">{m.title}</p>
      <div className="mt-3 space-y-3">
        {m.sums.map((x) => (
          <div key={x.end} className="space-y-1 rounded-md bg-gray-50 px-3 py-2">
            <div className="text-xs text-gray-600">{x.end === "lowest" ? "Starting price (this one sets the score)" : "Highest price"}</div>
            <Sum title="Site adds" parts={x.now} total={x.nowTotal} tone="wrong" />
            {x.fixed && x.fixedTotal != null && <Sum title="Should be" parts={x.fixed} total={x.fixedTotal} tone="right" />}
          </div>
        ))}
      </div>
      <p className="mt-2 max-w-3xl text-sm text-gray-700">{m.why}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {m.links.map((l) => <Out key={l.url} href={l.url}>{l.label}</Out>)}
        {m.after && <span className="tabular-nums text-gray-700">{m.before.score === m.after.score ? <>Score stays {m.after.score ?? "none"}</> : <>Score {m.before.score ?? "none"} → <strong>{m.after.score ?? "none"}</strong></>}</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {m.canFix && (sure ? (
          <>
            <button type="button" disabled={busy} onClick={() => { setSure(false); onFix(); }} className={`${btn} bg-gray-900 text-white`}>Yes, change the live site</button>
            <button type="button" onClick={() => setSure(false)} className="min-h-[40px] px-2 text-sm text-gray-600 underline">Cancel</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => setSure(true)} className={`${btn} bg-violet-800 text-white hover:bg-violet-900`}>Fix the math</button>
        ))}
        {!sure && <button type="button" disabled={busy} onClick={() => onDismiss(true)} className={`${btn} border border-gray-400 bg-white text-gray-900 hover:bg-gray-50`}>Leave as is</button>}
        {!m.canFix && <span className="text-sm text-gray-600">{m.edited ? "You've edited these prices since this was found. Check them in Products." : "No single right number here. Change it in Products if you want to."}</span>}
      </div>
      <Comments target={m.key} talk={talk} />
    </li>
  );
}

export function PricesTab() {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("todo");
  const [confirming, setConfirming] = useState<string | null>(null);
  // Rows answered in this sitting stay on screen, so Undo doesn't vanish with the click.
  const [kept, setKept] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const j = await fetch("/api/admin/price-audit", { cache: "no-store" }).then((r) => r.json());
      if (!j?.ok) throw new Error(j?.error);
      setData(j.data);
      setState(j.data ? "ready" : "empty");
    } catch {
      setState((s) => (s === "ready" ? s : "error"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const post = async (id: string, body: object, done?: string) => {
    setBusy(id);
    setMsg(null);
    try {
      const j = await fetch("/api/admin/price-audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
      if (!j?.ok) throw new Error(j?.error || "That didn't save.");
      await load();
      if (done) setMsg({ ok: true, text: done });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error && e.message ? e.message : "That didn't save. Check your connection and try again." });
      return false;
    } finally {
      setBusy(null);
    }
  };
  const answer = (r: Row, a: "yes" | "no" | null, note?: string) => {
    setKept((k) => new Set(k).add(r.key));
    void post(r.key, { action: "answer", key: r.key, answer: a, value: r.current.state === "changed" ? r.current.value : r.published, note });
  };

  const rows = useMemo(() => data?.models.flatMap((m) => m.items) ?? [], [data]);
  const count = (f: Filter) => (f === "all" ? rows.length : f === "todo" ? rows.filter(needsAnswer).length : rows.filter((r) => r.verdict === f).length);
  const show = (r: Row) => filter === "all" || (filter === "todo" ? needsAnswer(r) || kept.has(r.key) : r.verdict === filter);

  const threads = data?.threads ?? [];
  const waiting = threads.filter((t) => t.waiting).length;
  const talk: Talk = {
    threads: new Map(threads.map((t) => [t.target, t])),
    busy: busy !== null,
    save: (target, text) => post("comment", { action: "comment", target, text }),
    remove: (id) => void post("comment", { action: "comment-remove", id }),
  };
  const open = data?.math.filter((m) => !m.dismissed) ?? [], left = data?.math.filter((m) => m.dismissed) ?? [];

  if (state === "loading") return <p className="text-sm text-gray-600">Loading prices…</p>;
  if (state === "error") return <p className="text-sm text-red-700">Couldn&apos;t load prices. Reload the page to try again.</p>;
  if (state === "empty" || !data) return <p className="text-sm text-gray-700">No price check has been saved here yet. The next one runs Monday morning.</p>;

  const filters: { id: Filter; label: string }[] = [{ id: "todo", label: "Needs an answer" }, ...ORDER.map((v) => ({ id: v as Filter, label: LOOK[v].label })), { id: "all", label: "All" }];
  const models = data.models.map((m) => ({ ...m, shown: m.items.filter(show).sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict)) })).filter((m) => m.shown.length || m.approved);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Prices</h2>
        <p className="mt-1 max-w-3xl text-sm text-gray-600">
          Each price as we published it, what the maker&apos;s page showed back then, and what it shows now. Last checked {day(data.updatedAt)}.
          Your answers save right away. The site only changes when you press Publish or fix the math.
        </p>
      </div>

      <details className="rounded-lg border border-gray-200 bg-white px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-gray-900">
          Comments{threads.length > 0 && <span className="font-normal text-gray-600">: {waiting ? `${waiting} waiting for Claude` : "all answered"}</span>}
        </summary>
        <p className="mt-2 max-w-3xl text-sm text-gray-600">Claude doesn&apos;t see these until you say &quot;read my comments&quot; in the chat, or the Monday check runs. A comment never changes the site by itself.</p>
        <Comments target={GENERAL} talk={talk} start />
        {threads.filter((t) => t.target !== GENERAL).map((t) => (
          <div key={t.target} className="mt-4 border-t border-gray-200 pt-3">
            <h3 className="text-sm font-semibold text-gray-900">{t.title}</h3>
            <Comments target={t.target} talk={talk} />
          </div>
        ))}
      </details>

      <ScanBox models={data.models} busy={busy} onScan={(m) => void post("scan", { action: "scan", productId: m.id }, `${m.name}: scan finished.`)} />

      {open.length > 0 && (
        <section aria-labelledby="math-h" className="overflow-hidden rounded-lg border-2 border-violet-700 bg-white">
          <header className="bg-violet-800 px-4 py-3 text-white">
            <h3 id="math-h" className="text-base font-semibold text-white">{open.length} price math {open.length === 1 ? "problem" : "problems"}</h3>
            <p className="mt-0.5 max-w-3xl text-sm text-violet-100">These are not price changes. We&apos;re adding up the wrong parts, so the total on the site is wrong, and sometimes the score too.</p>
          </header>
          <ul className="divide-y divide-gray-200">
            {open.map((m) => (
              <MathCard key={m.id} m={m} busy={busy !== null} talk={talk}
                onFix={() => void post(m.id, { action: "math-fix", id: m.id }, `${m.name}: the math is fixed on the live site.`)}
                onDismiss={() => void post(m.id, { action: "math-dismiss", id: m.id, dismissed: true })} />
            ))}
          </ul>
        </section>
      )}
      {left.length > 0 && (
        <details className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          <summary className="cursor-pointer font-medium text-gray-900">{left.length} math {left.length === 1 ? "problem" : "problems"} you left as is</summary>
          <ul className="mt-2 space-y-1">{left.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2">{m.name}: {m.title}
              <button type="button" disabled={busy !== null} onClick={() => void post(m.id, { action: "math-dismiss", id: m.id, dismissed: false })} className="min-h-[40px] px-2 underline">Bring back</button></li>
          ))}</ul>
        </details>
      )}
      <div aria-live="polite">{msg && <p className={`rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}</div>

      <h3 className="pt-2 text-base font-semibold text-gray-900">Price changes</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show prices">
        {filters.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => { setFilter(f.id); setKept(new Set()); }}
            className={`min-h-[40px] rounded-full border px-3 text-sm ${filter === f.id ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"}`}>
            {f.label} <span className="tabular-nums opacity-80">{count(f.id)}</span>
          </button>
        ))}
      </div>
      {filter !== "todo" && filter !== "all" && <p className="text-sm text-gray-600">{LOOK[filter].meaning}</p>}

      {models.length === 0 && <p className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700">{filter === "todo" ? "Nothing needs an answer right now." : "No prices in this group."}</p>}

      {models.map((m) => (
        <section key={m.id} className="overflow-hidden rounded-lg border border-gray-200 bg-white" aria-label={m.name}>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
            <h3 className="font-semibold text-gray-900">{m.name}</h3>
            {m.approved > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-700">
                <span className="tabular-nums">
                  Starting price {m.before.entry != null ? money(m.before.entry) : "none"} → {m.after.entry != null ? money(m.after.entry) : "none"}, score {m.before.score ?? "none"} → {m.after.score ?? "none"}
                </span>
                {confirming === m.id ? (
                  <>
                    <button type="button" disabled={busy !== null} className="min-h-[40px] rounded-md bg-gray-900 px-4 font-semibold text-white disabled:opacity-50"
                      onClick={() => { setConfirming(null); void post(m.id, { action: "publish", productId: m.id }, `${m.name}: ${m.approved} ${m.approved === 1 ? "price is" : "prices are"} live.`); }}>
                      Put {m.approved === 1 ? "it" : `all ${m.approved}`} on the live site
                    </button>
                    <button type="button" className="min-h-[40px] px-2 underline" onClick={() => setConfirming(null)}>Cancel</button>
                  </>
                ) : (
                  <button type="button" disabled={busy !== null} onClick={() => setConfirming(m.id)} className="min-h-[40px] rounded-md bg-gray-900 px-4 font-semibold text-white disabled:opacity-50">
                    {busy === m.id ? "Publishing…" : `Publish ${m.approved} ${m.approved === 1 ? "price" : "prices"}`}
                  </button>
                )}
              </div>
            )}
          </header>
          <ul className="divide-y divide-gray-200">{m.shown.map((r) => <PriceRow key={r.key} r={r} model={m} busy={busy !== null} talk={talk} onAnswer={answer} />)}</ul>
        </section>
      ))}
    </div>
  );
}
