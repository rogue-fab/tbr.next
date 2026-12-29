// lib/feedback.ts: reader votes on the hidden extras. One app_settings row per extra, so no schema change.
// Keeps totals only, plus today's anonymous daily codes (see dailyVisitorHash): one vote per device, and a cap per connection.
import { sql } from "./db";
import { dailyVisitorHash } from "./analytics";
import { EXTRAS, VOTES, type Tally, type VoteId } from "./feedbackItems";

/** People in one shop share an address, so each device there gets its own vote, up to this many a day. */
export const VOTES_PER_SOURCE = 20;
const MAX_SOURCES = 5000;

type Row = { votes: Tally; lastAt: string | null; day: string; seen: Record<string, number> };
const keyOf = (item: string) => `feedback:${item}`;
const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

function read(v: any): Row {
  return {
    votes: Object.fromEntries(VOTES.map((o) => [o.id, count(v?.votes?.[o.id])])) as Tally,
    lastAt: typeof v?.lastAt === "string" ? v.lastAt : null,
    day: typeof v?.day === "string" ? v.day : "",
    seen: v?.seen && typeof v.seen === "object" && !Array.isArray(v.seen) ? v.seen : {},
  };
}

/** Many connections get a new IPv6 address every few hours, but the first half stays the same. */
export const network = (ip: string) => {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((x) => x.toLowerCase().replace(/^0+(?=.)/, "")).join(":");
};

export type Refused = "device" | "connection";
/** The row after one more vote, or why it doesn't count. */
export function addVote(value: unknown, vote: VoteId, source: string, device: string, now: Date): Row | Refused {
  const row = read(value), day = now.toISOString().slice(0, 10);
  const seen = row.day === day ? row.seen : {};
  const used = count(seen[source]), dev = `d:${device}`;
  if (seen[dev]) return "device";
  if (used >= VOTES_PER_SOURCE || Object.keys(seen).length >= MAX_SOURCES) return "connection";
  return { votes: { ...row.votes, [vote]: row.votes[vote] + 1 }, lastAt: now.toISOString(), day, seen: { ...seen, [source]: used + 1, [dev]: 1 } };
}

export async function getTally(item: string): Promise<Tally> {
  const rows = await sql`select value from app_settings where key = ${keyOf(item)} limit 1`;
  return read(rows[0]?.value).votes;
}

type Cast = { counted: boolean; why?: Refused; votes: Tally };
/** `device` is the browser name and screen size: enough to spot the same device again today, never stored as is. */
export async function castVote(item: string, vote: VoteId, ip: string, device: string): Promise<Cast> {
  const net = network(ip), source = dailyVisitorHash(net, "vote") ?? "unknown", dev = dailyVisitorHash(net, `vote|${device}`) ?? "unknown";
  return sql.begin(async (tx) => {
    await tx`insert into app_settings (key, value, updated_at) values (${keyOf(item)}, '{}'::jsonb, now()) on conflict (key) do nothing`;
    const rows = await tx`select value from app_settings where key = ${keyOf(item)} for update`;
    const next = addVote(rows[0]?.value, vote, source, dev, new Date());
    if (typeof next === "string") return { counted: false, why: next, votes: read(rows[0]?.value).votes };
    await tx`update app_settings set value = ${tx.json(next as any)}, updated_at = now() where key = ${keyOf(item)}`;
    return { counted: true, votes: next.votes };
  }) as Promise<Cast>;
}

export async function allFeedback() {
  const rows = await sql`select key, value from app_settings where key like 'feedback:%'`;
  const by = new Map(rows.map((r) => [r.key as string, read(r.value)]));
  return Object.entries(EXTRAS).map(([id, e]) => ({ id, ...e, votes: by.get(keyOf(id))?.votes ?? read(null).votes, lastAt: by.get(keyOf(id))?.lastAt ?? null }));
}
