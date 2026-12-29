"use client";

import { useEffect, useState } from "react";
import VoteBars from "../../VoteBars";
import { totalVotes, type Tally } from "../../../lib/feedbackItems";

type Item = { id: string; title: string; path: string; votes: Tally; lastAt: string | null };

export function FeedbackTab() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    fetch("/api/admin/feedback", { cache: "no-store" }).then((r) => r.json()).then((d) => (d.ok ? setItems(d.items) : setError(d.error || "Couldn't load votes."))).catch(() => setError("Couldn't load votes."));
  };
  useEffect(load, []);

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Votes on hidden extras</h2>
        <button type="button" onClick={load} className="min-h-[40px] rounded-md border border-gray-300 px-3 text-sm font-medium hover:bg-gray-100">Refresh</button>
      </div>
      <p className="mt-1 text-sm text-gray-600">Readers answer &quot;Did you like this?&quot; on each hidden page.</p>
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      {!items && !error && <p className="mt-4 text-sm text-gray-600">Loading votes…</p>}
      {items?.map((i) => {
        const n = totalVotes(i.votes);
        return (
          <section key={i.id} data-extra={i.id} className="mt-5 rounded-lg border border-gray-200 bg-white p-4">
            <h3 className="font-semibold"><a href={i.path} target="_blank" rel="noopener" className="underline">{i.title}</a></h3>
            <p className="mb-4 text-sm text-gray-600">{n === 0 ? "No votes yet." : `${n} ${n === 1 ? "vote" : "votes"}, last on ${new Date(i.lastAt!).toLocaleString()}`}</p>
            {n > 0 && <VoteBars votes={i.votes} />}
          </section>
        );
      })}
    </div>
  );
}
