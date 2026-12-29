"use client";

import { useEffect, useState } from "react";
import VoteBars from "./VoteBars";
import { VOTES, isVote, type Tally, type VoteId } from "../lib/feedbackItems";

/** "Did you like this?" Shows the results once you've voted. */
export default function ExtraVote({ item }: { item: string }) {
  const [mine, setMine] = useState<VoteId | null>(null);
  const [votes, setVotes] = useState<Tally | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const store = `tbr-vote:${item}`;

  // Someone who already voted in this browser sees the results straight away.
  useEffect(() => {
    let old: string | null = null;
    try { old = localStorage.getItem(store); } catch { /* storage is off */ }
    if (!isVote(old)) return;
    setMine(old);
    fetch(`/api/feedback?item=${encodeURIComponent(item)}`).then((r) => r.json()).then((d) => (d.ok ? setVotes(d.votes) : setNote(d.error))).catch(() => setNote("Results aren't available right now."));
  }, [item, store]);

  const send = async (vote: VoteId) => {
    setBusy(true);
    setNote("");
    try {
      const d = await (await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item, vote, screen: [window.screen.width, window.screen.height].sort((a, b) => a - b).join("x") }) })).json();
      if (!d.ok) throw new Error(d.error);
      setVotes(d.votes);
      if (d.counted) {
        setMine(vote);
        try { localStorage.setItem(store, vote); } catch { /* storage is off */ }
      } else if (d.why === "device") {
        try { localStorage.setItem(store, vote); } catch { /* storage is off */ }
        setNote("This device already voted today, so we didn't count it twice.");
      } else setNote("We've had a lot of votes from your connection today, so this one wasn't counted.");
    } catch (e) {
      setNote(e instanceof Error && e.message ? e.message : "Your vote wasn't saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="vote" className="mt-10 rounded-lg border-2 border-[color:var(--hb-bar)] p-5">
      <h2 className="text-xl font-semibold">{mine ? "Thanks for voting" : "Did you like this?"}</h2>
      <p className="mt-1 text-sm">{mine ? "Here's what everyone said:" : "If enough people do, we'll hide more of them. Vote to see the results."}</p>
      <div className="mt-4" aria-live="polite">
        {votes && <VoteBars votes={votes} mine={mine} />}
        {!votes && !mine && (
          <div className="flex flex-wrap gap-2">
            {VOTES.map((o) => (
              <button key={o.id} type="button" disabled={busy} onClick={() => send(o.id)} className="min-h-[44px] rounded-md border-2 border-current px-4 text-sm font-bold hover:border-[color:var(--hb-btn)] hover:bg-[var(--hb-btn)] hover:text-[color:var(--hb-btn-ink)] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--hb-bar)] disabled:opacity-50">{o.label}</button>
            ))}
          </div>
        )}
        {note && <p className="mt-3 text-sm">{note}</p>}
      </div>
    </section>
  );
}
