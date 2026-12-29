import { VOTES, totalVotes, type Tally, type VoteId } from "../lib/feedbackItems";

/** Results of a reader vote. Used on the page and in the admin panel. */
export default function VoteBars({ votes, mine }: { votes: Tally; mine?: VoteId | null }) {
  const total = totalVotes(votes);
  return (
    <ul className="space-y-3">
      {VOTES.map((o) => {
        const n = votes[o.id], pct = total ? Math.round((n / total) * 100) : 0;
        return (
          <li key={o.id} data-vote={o.id}>
            <div className="flex justify-between gap-3 text-sm">
              <span className={mine === o.id ? "font-bold" : ""}>{o.label}{mine === o.id && " (your vote)"}</span>
              <span className="tabular-nums">{pct}% · {n} {n === 1 ? "vote" : "votes"}</span>
            </div>
            <div className="mt-1 h-3 rounded-sm bg-slate-500/25"><div className="h-3 rounded-sm bg-[var(--hb-bar)]" style={{ width: `${pct}%` }} /></div>
          </li>
        );
      })}
    </ul>
  );
}
