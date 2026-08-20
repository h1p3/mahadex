import { useState, useEffect } from "react";
import { useAuthStore } from "../store/authStore";

interface VoteOption {
  id: string;
  label: string;
  description: string;
  target_address: string | null;
}

interface TallyRow {
  option_id: string;
  vote_count: string;
  total_weight: string;
}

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
  result: { tally: TallyRow[]; turnout: number; totalWeight: number } | null;
  options: VoteOption[];
  tally: TallyRow[];
  turnout: number;
}

interface Props {
  vote: Vote;
  onVoteCast: () => void;
}

function modeLabel(mode: string) {
  const map: Record<string, string> = {
    peer_review: "Peer Review (mediators only)",
    deal_weighted: "Deal Weighted (traders only)",
    hybrid: "Hybrid (deals × rating)",
  };
  return map[mode] || mode;
}

function purposeColor(purpose: string) {
  const map: Record<string, string> = {
    mediator_approval: "bg-amber-500/15 text-amber-300 border-amber-500/20",
    fund_allocation: "bg-purple-500/15 text-purple-300 border-purple-500/20",
    platform_param: "bg-blue-500/15 text-blue-300 border-blue-500/20",
    general: "bg-gray-500/15 text-gray-300 border-gray-500/20",
  };
  return map[purpose] || "bg-gray-500/15 text-gray-300 border-gray-500/20";
}

export function VotingPanel({ vote, onVoteCast }: Props) {
  const token = useAuthStore((s) => s.token);
  const address = useAuthStore((s) => s.address);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voted, setVoted] = useState(false);

  const isActive = vote.status === "active" && vote.end_at > Date.now();
  const totalWeight = vote.tally?.reduce((s, r) => s + parseFloat(r.total_weight || "0"), 0) || 0;
  const ended = vote.end_at < Date.now();

  const handleVote = async () => {
    if (!selectedOption || !token) return;
    setVoting(true);
    setError(null);
    try {
      const res = await fetch(`/api/votes/${vote.id}/cast`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ optionId: selectedOption }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || "Vote failed"); }
      setVoted(true);
      onVoteCast();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vote failed");
    } finally {
      setVoting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-950 p-5 transition-all hover:border-gray-700/60">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-bold text-white">{vote.title}</h3>
            {ended && <span className="text-xs text-gray-500">(ended)</span>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium border ${purposeColor(vote.purpose)}`}>{vote.purpose.replace("_", " ")}</span>
            <span className="inline-flex items-center rounded-full bg-gray-800/60 px-2 py-0.5 text-[10px] font-medium text-gray-400 border border-gray-700/50">{modeLabel(vote.mode)}</span>
            {isActive && <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300 border border-emerald-500/20">Active</span>}
          </div>
        </div>
        <div className="text-right text-xs text-gray-500 shrink-0">
          <div>{new Date(vote.end_at).toLocaleDateString()}</div>
          <div className="text-gray-600">{vote.turnout || 0} votes</div>
        </div>
      </div>

      {vote.description && <p className="text-sm text-gray-500 mb-4">{vote.description}</p>}

      <div className="space-y-2">
        {vote.options.map((opt) => {
          const optTally = vote.tally?.find((t) => t.option_id === opt.id);
          const optWeight = parseFloat(optTally?.total_weight || "0");
          const pct = totalWeight > 0 ? (optWeight / totalWeight) * 100 : 0;
          const isSelected = selectedOption === opt.id;
          return (
            <div key={opt.id}>
              <button onClick={() => { if (isActive && !voted) setSelectedOption(opt.id); }}
                className={`w-full rounded-xl border px-4 py-3 text-left transition-all ${
                  isSelected
                    ? "border-emerald-600/50 bg-emerald-500/10"
                    : "border-gray-800/60 bg-gray-800/30 hover:border-gray-700/60"
                } ${(!isActive || voted) ? "cursor-default" : "cursor-pointer"}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isActive && !voted && (
                      <div className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                        isSelected ? "border-emerald-400 bg-emerald-400" : "border-gray-600"
                      }`}>
                        {isSelected && <div className="h-2 w-2 rounded-full bg-gray-950" />}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="block text-sm font-medium text-gray-200">{opt.label}</span>
                      {opt.description && <span className="block text-xs text-gray-500 mt-0.5">{opt.description}</span>}
                    </div>
                  </div>
                  {optTally && (
                    <span className="text-xs text-gray-500 shrink-0 tabular-nums">{optWeight.toFixed(1)} ({pct.toFixed(1)}%)</span>
                  )}
                </div>
                {optTally && totalWeight > 0 && (
                  <div className="mt-2 h-1.5 w-full rounded-full bg-gray-800/60 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </button>
              {opt.target_address && (
                <p className="mt-0.5 text-[11px] text-gray-600 font-mono px-4">Target: {opt.target_address.slice(0, 20)}...</p>
              )}
            </div>
          );
        })}
      </div>

      {error && (
        <div className="mt-3 rounded-xl bg-red-500/10 border border-red-500/20 px-3 py-2">
          <p className="text-xs text-red-400">{error}</p>
        </div>
      )}

      {voted && (
        <div className="mt-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2">
          <p className="text-xs text-emerald-400 font-medium">Vote recorded!</p>
        </div>
      )}

      {isActive && !voted && (
        <div className="mt-3 flex gap-3">
          <button onClick={handleVote} disabled={!selectedOption || voting}
            className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-emerald-500/25 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100">
            {voting ? "Casting vote..." : "Vote"}
          </button>
        </div>
      )}
    </div>
  );
}
