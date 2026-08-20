import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useWalletStore } from "../store/walletStore";
import { useAppStore } from "../store/appStore";
import { useAuthStore } from "../store/authStore";
import {
  getDashboard,
  getWallet,
  promoteListing,
  updatePromotion,
  cancelPromotion,
  getListingStats,
  startMockViews,
  type DashboardPromotion,
  type DashboardStats,
  type ListingStats,
  type AdWallet,
} from "../services/ads";

type Tab = "overview" | "promote" | "stats";

export default function SellerAdDashboard() {
  const { t } = useTranslation();
  const { connected, address } = useWalletStore();
  const { token } = useAuthStore();
  const allListings = useAppStore((s) => s.listings);

  const [tab, setTab] = useState<Tab>("overview");
  const [promotions, setPromotions] = useState<DashboardPromotion[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Wallet
  const [wallet, setWallet] = useState<AdWallet | null>(null);

  // Promote form state
  const [selectedListingId, setSelectedListingId] = useState("");
  const [budget, setBudget] = useState("100");
  const [costPerView, setCostPerView] = useState("0.01");
  const [expiresInDays, setExpiresInDays] = useState("30");
  const [promoting, setPromoting] = useState(false);
  const [promoteSuccess, setPromoteSuccess] = useState(false);

  // Per-listing stats
  const [selectedStatsListing, setSelectedStatsListing] = useState<string | null>(null);
  const [listingStats, setListingStats] = useState<ListingStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // Mock views
  const [mockCount, setMockCount] = useState("50");
  const [mocking, setMocking] = useState(false);
  const [mockResult, setMockResult] = useState<string | null>(null);

  const myListings = allListings.filter((l) => l.sellerAddress === address);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    Promise.all([
      getDashboard(token).then(d => { setPromotions(d.promotions); setStats(d.stats); }),
      getWallet(token).then(setWallet).catch(() => {}),
    ]).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, [token]);

  const handlePromote = async () => {
    if (!token || !selectedListingId) return;
    setPromoting(true);
    setError(null);
    try {
      const res = await promoteListing(token, selectedListingId, parseFloat(budget), parseFloat(costPerView), parseInt(expiresInDays) || undefined);
      setPromoteSuccess(true);
      setWallet(prev => prev ? { ...prev, balance: res.balance } : null);
      const data = await getDashboard(token);
      setPromotions(data.promotions);
      setStats(data.stats);
      setTimeout(() => setPromoteSuccess(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to promote");
    }
    setPromoting(false);
  };

  const handlePauseResume = async (promo: DashboardPromotion) => {
    if (!token) return;
    const newStatus = promo.status === "active" ? "paused" : "active";
    await updatePromotion(token, promo.id, { status: newStatus });
    setPromotions((prev) => prev.map((p) => p.id === promo.id ? { ...p, status: newStatus } : p));
  };

  const handleCancel = async (promo: DashboardPromotion) => {
    if (!token) return;
    await cancelPromotion(token, promo.id);
    setPromotions((prev) => prev.map((p) => p.id === promo.id ? { ...p, status: "cancelled" } : p));
  };

  const handleViewStats = async (listingId: string) => {
    if (!token) return;
    setSelectedStatsListing(listingId);
    setLoadingStats(true);
    setMockResult(null);
    try {
      const s = await getListingStats(token, listingId);
      setListingStats(s);
    } catch { /* ignore */ }
    setLoadingStats(false);
  };

  const handleMockViews = async () => {
    if (!token || !selectedStatsListing) return;
    setMocking(true);
    setMockResult(null);
    setError(null);
    try {
      const res = await startMockViews(token, selectedStatsListing, parseInt(mockCount) || 50);
      setMockResult(`Created ${res.inserted} mock views`);
      // Refresh stats
      const s = await getListingStats(token, selectedStatsListing);
      setListingStats(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mock views failed");
    }
    setMocking(false);
  };

  if (!connected) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
          <svg className="h-7 w-7 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.25z" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-white">{t("ads.connectTitle")}</h2>
        <p className="mt-1 text-sm text-gray-500">{t("ads.connectDesc")}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">{t("ads.title")}</h1>
        <p className="mt-1 text-sm text-gray-500">{t("ads.subtitle")}</p>
      </div>

      {/* Wallet Balance Bar */}
      <div className="mb-6 rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/20">
              <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="text-xs text-gray-500 mb-0.5">{t("ads.creditBalance")}</p>
              <p className="text-xl font-bold text-amber-400">
                {wallet ? `${wallet.balance.toFixed(2)} USE` : "—"}
              </p>
            </div>
          </div>
          <div className="text-right">
            {wallet && wallet.totalEarned > 0 && (
              <span className="text-xs text-gray-500">{t("ads.totalEarned")}: <span className="text-gray-300">{wallet.totalEarned.toFixed(2)}</span></span>
            )}
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="mb-6 flex gap-1 rounded-xl border border-gray-800/60 bg-gray-900/50 p-1 w-fit">
        {(["overview", "promote", "stats"] as const).map((t_) => (
          <button key={t_} onClick={() => setTab(t_)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 ${
              tab === t_ ? "bg-gray-800 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"
            }`}>
            {t(`ads.tab.${t_}`)}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-red-400">{error}</div>
      )}

      {/* Overview Tab */}
      {tab === "overview" && (
        <div className="animate-fade-in space-y-6">
          {stats && (
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: t("ads.totalPromotions"), value: stats.totalPromotions, color: "emerald" },
                { label: t("ads.totalViews"), value: stats.totalViews, color: "cyan" },
                { label: t("ads.totalSpent"), value: `${stats.totalSpent.toFixed(2)} USE`, color: "amber" },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                  <p className="text-xs text-gray-500 mb-1">{s.label}</p>
                  <p className={`text-2xl font-bold text-${s.color}-400`}>{s.value}</p>
                </div>
              ))}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-12">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
            </div>
          ) : promotions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
                <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-white">{t("ads.noPromotions")}</h3>
              <p className="mt-1 text-xs text-gray-500">{t("ads.noPromotionsDesc")}</p>
              <button onClick={() => setTab("promote")}
                className="mt-4 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15">
                {t("ads.promoteFirst")}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {promotions.map((promo) => (
                <div key={promo.id}
                  className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4 transition-all hover:border-gray-700/60">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      {promo.imageUrl ? (
                        <img src={promo.imageUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-800/50 border border-gray-700/50">
                          <span className="text-lg">📦</span>
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">{promo.title}</h3>
                        <p className="text-xs text-gray-500">{promo.price} USE {promo.assetClass && `· ${promo.assetClass}`}</p>
                        <div className="mt-1 flex items-center gap-3 text-xs text-gray-500">
                          <span>{t("ads.views")}: <span className="text-white font-medium">{promo.totalViews}</span></span>
                          <span>{t("ads.spent")}: <span className="text-amber-400 font-medium">{promo.totalSpent.toFixed(2)}</span></span>
                          <span>{t("ads.budget")}: <span className="text-white font-medium">{promo.budget}</span></span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        promo.status === "active" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : promo.status === "paused" ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                        : "bg-gray-800 text-gray-500 border border-gray-700/50"
                      }`}>
                        {promo.status}
                      </span>
                      {promo.status !== "cancelled" && promo.status !== "completed" && (
                        <button onClick={() => handlePauseResume(promo)}
                          className="rounded-lg border border-gray-700/50 bg-gray-800/50 px-2 py-1 text-[11px] text-gray-400 hover:text-white transition-colors">
                          {promo.status === "active" ? t("ads.pause") : t("ads.resume")}
                        </button>
                      )}
                      {promo.status !== "cancelled" && (
                        <button onClick={() => handleCancel(promo)}
                          className="rounded-lg border border-red-500/20 bg-red-500/5 px-2 py-1 text-[11px] text-red-400 hover:text-red-300 transition-colors">
                          {t("ads.cancel")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Promote Tab */}
      {tab === "promote" && (
        <div className="animate-fade-in max-w-lg">
          <div className="rounded-2xl border border-amber-500/10 bg-gradient-to-b from-amber-950/10 to-gray-950 p-6">
            <div className="flex items-center gap-2 mb-4">
              <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
              <h3 className="text-lg font-semibold text-white">{t("ads.promoteNew")}</h3>
            </div>

            {wallet && (
              <div className="mb-4 rounded-xl border border-amber-500/10 bg-amber-500/5 px-4 py-2 flex items-center justify-between">
                <span className="text-xs text-gray-400">{t("ads.creditBalance")}</span>
                <span className="text-sm font-bold text-amber-400">{wallet.balance.toFixed(2)} USE</span>
              </div>
            )}

            {promoteSuccess && (
              <div className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-400">
                {t("ads.promoteSuccess")}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">{t("ads.selectListing")}</label>
                <select value={selectedListingId} onChange={(e) => setSelectedListingId(e.target.value)}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none">
                  <option value="">{t("ads.chooseListing")}</option>
                  {myListings.map((l) => (
                    <option key={l.id} value={l.id}>{l.title} ({l.price} USE)</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">{t("ads.budget")} (USE)</label>
                <input type="number" value={budget} onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  min="1" step="10" />
                <p className="mt-1 text-[11px] text-gray-600">{t("ads.budgetDesc")}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">{t("ads.costPerView")} (USE)</label>
                <input type="number" value={costPerView} onChange={(e) => setCostPerView(e.target.value)}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  min="0.001" step="0.001" />
                <p className="mt-1 text-[11px] text-gray-600">{t("ads.costPerViewDesc")}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">{t("ads.expiresIn")} ({t("common.days")})</label>
                <input type="number" value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}
                  className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  min="1" max="365" />
                <p className="mt-1 text-[11px] text-gray-600">{t("ads.expiresInDesc")}</p>
              </div>

              <div className="rounded-xl border border-gray-800/60 bg-gray-800/30 p-4">
                <p className="text-xs text-gray-500 mb-2">{t("ads.preview")}</p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-400">{t("ads.maxViews")}</span>
                  <span className="text-sm font-medium text-white">
                    {parseFloat(budget) > 0 && parseFloat(costPerView) > 0
                      ? Math.floor(parseFloat(budget) / parseFloat(costPerView))
                      : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-sm text-gray-400">{t("ads.estimatedCost")}</span>
                  <span className="text-sm font-medium text-amber-400">{budget} USE</span>
                </div>
                {wallet && (
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-sm text-gray-400">{t("ads.afterPromo")}</span>
                    <span className="text-sm font-medium text-gray-300">
                      {Math.max(0, wallet.balance - parseFloat(budget || "0")).toFixed(2)} USE
                    </span>
                  </div>
                )}
              </div>

              <button onClick={handlePromote} disabled={!!(!selectedListingId || promoting || (wallet && wallet.balance < parseFloat(budget || "0")))}
                className={`w-full rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed ${
                  wallet && wallet.balance < parseFloat(budget || "0")
                    ? "bg-gray-700"
                    : "bg-gradient-to-r from-amber-500 to-amber-600 shadow-amber-500/15 hover:shadow-amber-500/25"
                }`}>
                {promoting ? t("ads.promoting")
                  : wallet && wallet.balance < parseFloat(budget || "0")
                    ? t("ads.insufficientCredits")
                    : t("ads.promoteNow")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stats Tab */}
      {tab === "stats" && (
        <div className="animate-fade-in space-y-6">
          <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-950 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-white">{t("ads.listingStats")}</h3>
            </div>
            <select value={selectedStatsListing || ""} onChange={(e) => { handleViewStats(e.target.value); }}
              className="w-full rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none">
              <option value="">{t("ads.chooseListing")}</option>
              {myListings.map((l) => (
                <option key={l.id} value={l.id}>{l.title}</option>
              ))}
            </select>
          </div>

          {/* Mock views panel */}
          {selectedStatsListing && (
            <div className="rounded-xl border border-dashed border-amber-500/20 bg-amber-500/[0.02] p-4">
              <div className="flex items-center gap-2 mb-3">
                <svg className="h-4 w-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" />
                </svg>
                <span className="text-xs font-medium text-amber-300">{t("ads.testTool")}</span>
              </div>
              <div className="flex items-center gap-3">
                <input type="number" value={mockCount} onChange={(e) => setMockCount(e.target.value)}
                  className="w-20 rounded-lg border border-gray-800 bg-gray-900/50 px-3 py-1.5 text-xs text-white text-center focus:border-amber-500 focus:outline-none"
                  min="1" max="500" />
                <button onClick={handleMockViews} disabled={mocking}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 transition-colors disabled:opacity-50">
                  {mocking ? t("ads.generating") : t("ads.generateMockViews")}
                </button>
                {mockResult && <span className="text-xs text-emerald-400">{mockResult}</span>}
              </div>
              <p className="mt-2 text-[10px] text-gray-600">{t("ads.mockViewsDesc")}</p>
            </div>
          )}

          {loadingStats && (
            <div className="flex justify-center py-8">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
            </div>
          )}

          {listingStats && !loadingStats && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                  <p className="text-xs text-gray-500 mb-1">{t("ads.uniqueViews")}</p>
                  <p className="text-3xl font-bold text-cyan-400">{listingStats.totalUniqueViews}</p>
                </div>
                <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                  <p className="text-xs text-gray-500 mb-1">{t("ads.topCategory")}</p>
                  <p className="text-2xl font-bold text-emerald-400">
                    {listingStats.topCategories.length > 0 ? listingStats.topCategories[0].category : "—"}
                  </p>
                </div>
              </div>

              {listingStats.viewsByDay.length > 0 && (
                <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                  <p className="text-xs text-gray-500 mb-3">{t("ads.viewsLast30Days")}</p>
                  <div className="flex items-end gap-1 h-24">
                    {listingStats.viewsByDay.map((d) => {
                      const maxViews = Math.max(...listingStats.viewsByDay.map((x) => x.views), 1);
                      const height = (d.views / maxViews) * 100;
                      return (
                        <div key={d.day} className="flex-1 flex flex-col items-center gap-1">
                          <div
                            className="w-full rounded-t bg-gradient-to-t from-cyan-500/60 to-cyan-400/80 transition-all"
                            style={{ height: `${Math.max(height, 4)}%` }}
                            title={`${d.views} views`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {listingStats.topCategories.length > 0 && (
                <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                  <p className="text-xs text-gray-500 mb-3">{t("ads.topCategories")}</p>
                  <div className="space-y-2">
                    {listingStats.topCategories.map((c) => {
                      const maxViews = listingStats.topCategories[0].views;
                      const pct = maxViews > 0 ? (c.views / maxViews) * 100 : 0;
                      return (
                        <div key={c.category} className="flex items-center gap-3">
                          <span className="w-24 text-xs text-gray-400 capitalize truncate">{c.category}</span>
                          <div className="flex-1 h-2 rounded-full bg-gray-800/50 overflow-hidden">
                            <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-xs text-gray-500 tabular-nums">{c.views}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
