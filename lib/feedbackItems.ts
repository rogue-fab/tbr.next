/** Hidden extras readers can vote on. Add a line here for each new one. */
export const EXTRAS: Record<string, { title: string; path: string }> = {
  springback: { title: "Springback and radial spring", path: "/springback" },
};
export const VOTES = [
  { id: "yes", label: "Yes, more like this" },
  { id: "ok", label: "It was OK" },
  { id: "no", label: "Not for me" },
] as const;
export type VoteId = (typeof VOTES)[number]["id"];
export type Tally = Record<VoteId, number>;
export const isExtra = (v: unknown): v is string => typeof v === "string" && Object.prototype.hasOwnProperty.call(EXTRAS, v);
export const isVote = (v: unknown): v is VoteId => VOTES.some((o) => o.id === v);
export const totalVotes = (t: Tally) => VOTES.reduce((n, o) => n + t[o.id], 0);
