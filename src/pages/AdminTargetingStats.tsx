import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "../store/authStore";
import { getInterestsStats, type InterestsStats } from "../services/ads";

export default function AdminTargetingStats() {
  const { t } = useTranslation();
  const { token, roles } = useAuthStore();
  const [stats, setStats] = useState<InterestsStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !roles.isAdmin) return;
    setLoading(true);
    getInterestsStats(token)
      .then(setStats)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token, roles.isAdmin]);

  if (!roles.isAdmin) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-white">{t("mediators.adminOnly")}</h1>
        <p className="mt-2 text-sm text-gray-500">{t("ads.adminSubtitle")}</p>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16 text-center">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400 inline-block" />
      </main>
    );
  }

  if (!stats) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16 text-center">
        <p className="text-sm text-gray-500">{error || t("ads.noData")}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white">{t("ads.adminTitle")}</h1>
        <p className="mt-1 text-sm text-gray-500">{t("ads.adminSubtitle")}</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 mb-8">
        <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
          <p className="text-xs text-gray-500 mb-1">{t("ads.uniqueViewers")}</p>
          <p className="text-3xl font-bold text-cyan-400">{stats.totalViews.unique_viewers}</p>
        </div>
        <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
          <p className="text-xs text-gray-500 mb-1">{t("ads.totalViewsAll")}</p>
          <p className="text-3xl font-bold text-emerald-400">{stats.totalViews.total_views}</p>
        </div>
      </div>

      {/* Top categories by interest */}
      <section className="mb-8">
        <h2 className="text-lg font-semibold text-white mb-4">{t("ads.interestByCategory")}</h2>
        {stats.topCategories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-8 text-center">
            <p className="text-sm text-gray-500">{t("ads.noInterestsYet")}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {stats.topCategories.map((c) => {
              const maxViews = stats.topCategories[0].total_views;
              const pct = maxViews > 0 ? (c.total_views / maxViews) * 100 : 0;
              return (
                <div key={c.category}
                  className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-white capitalize">{c.category}</span>
                    <div className="flex items-center gap-4 text-xs text-gray-500">
                      <span>{t("ads.views")}: <span className="text-white">{c.total_views}</span></span>
                      <span>{t("ads.clicks")}: <span className="text-emerald-400">{c.total_clicks}</span></span>
                      <span>{t("ads.users")}: <span className="text-cyan-400">{c.unique_users}</span></span>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-gray-800/50 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* View distribution by category */}
      <section className="mb-8">
        <h2 className="text-lg font-semibold text-white mb-4">{t("ads.viewDistribution")}</h2>
        {stats.viewDistribution.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-8 text-center">
            <p className="text-sm text-gray-500">{t("ads.noViewsYet")}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4">
            <div className="space-y-2">
              {stats.viewDistribution.map((c) => {
                const maxViews = stats.viewDistribution[0].views;
                const pct = maxViews > 0 ? (c.views / maxViews) * 100 : 0;
                return (
                  <div key={c.category} className="flex items-center gap-3">
                    <span className="w-24 text-xs text-gray-400 capitalize truncate">{c.category}</span>
                    <div className="flex-1 h-2 rounded-full bg-gray-800/50 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-400 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="text-xs text-gray-500 tabular-nums">{c.views}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Top users by interest diversity */}
      <section>
        <h2 className="text-lg font-semibold text-white mb-4">{t("ads.topUsers")}</h2>
        {stats.topUsers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-8 text-center">
            <p className="text-sm text-gray-500">{t("ads.noUsersYet")}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 overflow-hidden">
            <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b border-gray-800/60 text-[11px] font-medium text-gray-500 uppercase tracking-wider">
              <div className="col-span-4">{t("ads.user")}</div>
              <div className="col-span-2 text-center">{t("ads.categoriesExplored")}</div>
              <div className="col-span-2 text-center">{t("ads.views")}</div>
              <div className="col-span-2 text-center">{t("ads.clicks")}</div>
              <div className="col-span-2 text-center">{t("ads.address")}</div>
            </div>
            {stats.topUsers.slice(0, 20).map((u, i) => (
              <div key={u.viewer_fingerprint}
                className="grid grid-cols-12 gap-2 px-4 py-2.5 border-b border-gray-800/30 last:border-0 hover:bg-gray-800/20 transition-colors">
                <div className="col-span-4 text-xs text-gray-400 font-mono truncate">
                  {u.viewer_address ? `${u.viewer_address.slice(0, 6)}...${u.viewer_address.slice(-4)}` : u.viewer_fingerprint.slice(0, 12)}
                </div>
                <div className="col-span-2 text-center text-xs text-white font-medium">{u.categories_explored}</div>
                <div className="col-span-2 text-center text-xs text-cyan-400">{u.total_views}</div>
                <div className="col-span-2 text-center text-xs text-emerald-400">{u.total_clicks}</div>
                <div className="col-span-2 text-center">
                  <span className="text-[10px] text-gray-600">#{i + 1}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
