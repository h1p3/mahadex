import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useWalletStore } from "../store/walletStore";
import { useEvmWalletStore } from "../store/evmWalletStore";
import { useAuthStore } from "../store/authStore";
import { MediatorApplyForm } from "../components/MediatorApplyForm";
import { VotingPanel } from "../components/VotingPanel";

interface MediatorApp {
  id: string;
  applicant_address: string;
  name: string;
  bio: string;
  description: string;
  status: string;
  created_at: number;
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
  result: { tally: { option_id: string; vote_count: string; total_weight: string }[]; turnout: number; totalWeight: number } | null;
  options: { id: string; label: string; description: string; target_address: string | null }[];
  tally: { option_id: string; vote_count: string; total_weight: string }[];
  turnout: number;
}

export default function Mediators() {
  const { t } = useTranslation();
  const connected = useWalletStore((s) => s.connected);
  const evmConnected = useEvmWalletStore((s) => s.connected);
  const address = useAuthStore((s) => s.address);
  const token = useAuthStore((s) => s.token);
  const roles = useAuthStore((s) => s.roles);
  const [showForm, setShowForm] = useState(false);
  const [approved, setApproved] = useState<MediatorApp[]>([]);
  const [myApp, setMyApp] = useState<MediatorApp | null>(null);
  const [pendingApps, setPendingApps] = useState<MediatorApp[]>([]);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [loading, setLoading] = useState(true);
  const [moderating, setModerating] = useState<string | null>(null);

  const walletConnected = connected || evmConnected;

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!roles.isAdmin) { setPendingApps([]); return; }
    fetch("/api/mediators/applications")
      .then((r) => r.json())
      .then((apps: MediatorApp[]) => {
        setPendingApps(apps.filter((a) => a.status === "pending" || a.status === "voting"));
      })
      .catch(() => {});
  }, [roles.isAdmin]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [approvedRes, votesRes] = await Promise.all([
        fetch("/api/mediators/approved"),
        fetch("/api/votes?purpose=mediator_approval&status=active"),
      ]);
      if (approvedRes.ok) setApproved(await approvedRes.json());
      if (votesRes.ok) setVotes(await votesRes.json());
    } catch { /* ignore */ }
    setLoading(false);
  };

  useEffect(() => {
    if (!address) { setMyApp(null); return; }
    fetch(`/api/mediators/applications`)
      .then((r) => r.json())
      .then((apps) => {
        const mine = apps.find((a: MediatorApp) => a.applicant_address === address);
        setMyApp(mine || null);
      })
      .catch(() => {});
  }, [address]);

  const handleFormSubmitted = () => {
    setShowForm(false);
    loadData();
  };

  const moderate = async (appId: string, action: "approve" | "reject") => {
    if (!token) return;
    setModerating(appId);
    try {
      const res = await fetch(`/api/mediators/${appId}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setPendingApps((prev) => prev.filter((a) => a.id !== appId));
        await loadData();
      }
    } catch { /* ignore */ }
    setModerating(null);
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">Mediators</h1>
        <p className="text-sm text-gray-500 mt-1">Community-approved mediators for dispute resolution.</p>
      </div>

      {!walletConnected ? (
        <div className="rounded-2xl border border-gray-800/60 bg-gray-900/30 p-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
            <svg className="h-6 w-6 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-white">Connect your wallet</h2>
          <p className="mt-1 text-sm text-gray-500">Connect to apply as a mediator or vote.</p>
        </div>
      ) : showForm ? (
        <MediatorApplyForm onSubmitted={handleFormSubmitted} onCancel={() => setShowForm(false)} />
      ) : (
        <>
          {!myApp && (
            <button onClick={() => setShowForm(true)}
              className="mb-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-emerald-500/25 transition-all hover:scale-[1.02] active:scale-[0.98]">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Apply as Mediator
            </button>
          )}

          {myApp && (
            <div className="mb-6 rounded-xl border border-amber-800/30 bg-amber-500/5 px-4 py-3">
              <p className="text-sm text-amber-300 font-medium">
                Your application: <span className="capitalize">{myApp.status}</span>
              </p>
              {myApp.status === "voting" && (
                <p className="text-xs text-amber-500 mt-0.5">Voting is in progress. Check the Votes section.</p>
              )}
            </div>
          )}

          {roles.isAdmin && pendingApps.length > 0 && (
            <section className="mb-8">
              <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                {t("mediators.moderation")}
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-400">
                  {pendingApps.length}
                </span>
              </h2>
              <div className="space-y-3">
                {pendingApps.map((app) => (
                  <div key={app.id} className="rounded-xl border border-cyan-900/40 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-white">{app.name}</p>
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-400 capitalize">
                            {app.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-mono text-gray-600 truncate">{app.applicant_address}</p>
                        {app.bio && <p className="mt-2 text-xs text-gray-500">{app.bio}</p>}
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => moderate(app.id, "approve")}
                          disabled={moderating === app.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50">
                          {moderating === app.id ? "..." : "Approve"}
                        </button>
                        <button
                          onClick={() => moderate(app.id, "reject")}
                          disabled={moderating === app.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600/90 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-500 disabled:opacity-50">
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {votes.length > 0 && (
            <section className="mb-8">
              <h2 className="text-lg font-bold text-white mb-4">Active Mediator Votes</h2>
              <div className="space-y-3">
                {votes.map((vote) => (
                  <VotingPanel key={vote.id} vote={vote as Vote} onVoteCast={loadData} />
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="text-lg font-bold text-white mb-4">Approved Mediators ({approved.length})</h2>
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
              </div>
            ) : approved.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
                <p className="text-sm text-gray-500">No approved mediators yet.</p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {approved.map((m) => (
                  <div key={m.id} className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-400 text-xs font-bold text-gray-950">
                        {m.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">{m.name}</p>
                        <p className="text-xs font-mono text-gray-600 truncate">{m.applicant_address.slice(0, 14)}...</p>
                      </div>
                    </div>
                    {m.bio && <p className="text-xs text-gray-500">{m.bio}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
