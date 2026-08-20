import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { VotingPanel } from "../components/VotingPanel";

interface Vote {
  id: string;
  title: string;
  description: string;
  purpose: string;
  mode: string;
  creator_address: string;
  start_at: number;
  end_at: number;
  status: string;
  metadata: Record<string, unknown>;
  result: { tally: { option_id: string; vote_count: string; total_weight: string }[]; turnout: number; totalWeight: number } | null;
  options: { id: string; label: string; description: string; target_address: string | null }[];
  tally: { option_id: string; vote_count: string; total_weight: string }[];
  turnout: number;
}

const PURPOSES = ["all", "mediator_approval", "fund_allocation", "platform_param", "general"] as const;

export default function Votes() {
  const { t } = useTranslation();
  const [votes, setVotes] = useState<Vote[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/votes");
      if (res.ok) setVotes(await res.json());
    } catch { /* ignore */ }
    setLoading(false);
  };

  const filtered = filter === "all" ? votes : votes.filter((v) => v.purpose === filter);
  const activeVotes = filtered.filter((v) => v.status === "active" && v.end_at > Date.now());
  const endedVotes = filtered.filter((v) => v.status === "closed" || v.end_at <= Date.now());

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Votes</h1>
        <p className="text-sm text-gray-500 mt-1">Community governance — participate in platform decisions.</p>
      </div>

      <div className="mb-6 flex gap-1.5 overflow-x-auto rounded-xl border border-gray-800/60 bg-gray-900/50 p-1 w-fit">
        {PURPOSES.map((p) => (
          <button key={p} onClick={() => setFilter(p)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
              filter === p ? "bg-gray-800 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"
            }`}>
            {p === "all" ? "All" : p.replace("_", " ")}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-16 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
            <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-white">No votes</h3>
          <p className="mt-1 text-xs text-gray-500">There are no active or past votes in this category.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {activeVotes.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Active ({activeVotes.length})</h2>
              <div className="space-y-3">
                {activeVotes.map((vote) => (
                  <VotingPanel key={vote.id} vote={vote} onVoteCast={loadData} />
                ))}
              </div>
            </section>
          )}

          {endedVotes.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Past ({endedVotes.length})</h2>
              <div className="space-y-3">
                {endedVotes.map((vote) => (
                  <VotingPanel key={vote.id} vote={vote} onVoteCast={loadData} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
