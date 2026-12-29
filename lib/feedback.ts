// lib/feedback.ts: reader votes on the hidden extras. One app_settings row per extra, so no schema change.
// Keeps totals only, plus today's vote count per anonymous daily code (see dailyVisitorHash) to stop ballot stuffing.
import { sql } from "./db";
import { dailyVisitorHash } from "./analytics";
import { EXTRAS, VOTES, type Tally, type VoteId } from "./feedbackItems";

/** People in one office share an address, so allow a few votes from each per day. */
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

/** The row after one more vote, or null when this source has used up its votes for today. */
export function addVote(value: unknown, vote: VoteId, source: string, now: Date): Row | null {
  const row = read(value), day = now.toISOString().slice(0, 10);
  const seen = row.day === day ? row.seen : {};
  const used = count(seen[source]);
  if (used >= VOTES_PER_SOURCE || (!used && Object.keys(seen).length >= MAX_SOURCES)) return null;
  return { votes: { ...row.votes, [vote]: row.votes[vote] + 1 }, lastAt: now.toISOString(), day, seen: { ...seen, [source]: used + 1 } };
}

export async function getTally(item: string): Promise<Tally> {
  const rows = await sql`select value from app_settings where key = ${keyOf(item)} limit 1`;
  return read(rows[0]?.value).votes;
}

export async function castVote(item: string, vote: VoteId, ip: string): Promise<{ counted: boolean; votes: Tally }> {
  const source = dailyVisitorHash(ip, "vote") ?? "unknown";
  return sql.begin(async (tx) => {
    await tx`insert into app_settings (key, value, updated_at) values (${keyOf(item)}, '{}'::jsonb, now()) on conflict (key) do nothing`;
    const rows = await tx`select value from app_settings where key = ${keyOf(item)} for update`;
    const next = addVote(rows[0]?.value, vote, source, new Date());
    if (!next) return { counted: false, votes: read(rows[0]?.value).votes };
    await tx`update app_settings set value = ${tx.json(next as any)}, updated_at = now() where key = ${keyOf(item)}`;
    return { counted: true, votes: next.votes };
  }) as Promise<{ counted: boolean; votes: Tally }>;
}

export async function allFeedback() {
  const rows = await sql`select key, value from app_settings where key like 'feedback:%'`;
  const by = new Map(rows.map((r) => [r.key as string, read(r.value)]));
  return Object.entries(EXTRAS).map(([id, e]) => ({ id, ...e, votes: by.get(keyOf(id))?.votes ?? read(null).votes, lastAt: by.get(keyOf(id))?.lastAt ?? null }));
}
