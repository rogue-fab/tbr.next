// lib/priceComments.ts: comments on the Prices tab. The owner writes them in the admin panel, Claude reads and
// replies to them from a chat. A comment is only ever text: nothing on the site acts on one.
export type PriceComment = {
  id: string;
  /** "general", or the key of the math problem or price it's about. */
  target: string;
  title: string;
  /** The numbers on screen when it was written, so it still makes sense after they change. */
  context: string;
  text: string;
  from: "owner" | "claude";
  at: string;
};
export type PriceComments = Record<string, PriceComment>;
export type CommentThread = { target: string; title: string; comments: PriceComment[]; waiting: boolean };

export const GENERAL = "general";
export const MAX_COMMENT = 2000;

/** Oldest comment first inside a thread, most recently active thread first. "waiting" = the owner spoke last. */
export function commentThreads(all: PriceComments): CommentThread[] {
  const by = new Map<string, PriceComment[]>();
  for (const c of Object.values(all).sort((a, b) => a.at.localeCompare(b.at))) by.set(c.target, [...(by.get(c.target) ?? []), c]);
  return [...by.entries()]
    .map(([target, comments]) => ({ target, title: comments[0]!.title, comments, waiting: comments[comments.length - 1]!.from === "owner" }))
    .sort((a, b) => b.comments[b.comments.length - 1]!.at.localeCompare(a.comments[a.comments.length - 1]!.at));
}
