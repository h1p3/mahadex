import { useTranslation } from "react-i18next";
import { useAppStore } from "../store/appStore";
import { useWalletStore } from "../store/walletStore";
import {
  confirmSale,
  getTimeRemaining,
  onSigningExpired,
  getPendingJobs,
  restoreJobs,
} from "../services/delayedSigning";
import { useEffect, useState } from "react";
import { getExplorerUrl } from "../config";
import { ChatBox } from "../components/ChatBox";
import { ReviewsSection } from "../components/ReviewsSection";

const statusColors: Record<string, { color: string; dot: string; key: string }> = {
  pending: { color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20", dot: "bg-yellow-400", key: "sales.statusPending" },
  claimed: { color: "bg-blue-500/10 text-blue-400 border-blue-500/20", dot: "bg-blue-400", key: "sales.statusClaimed" },
  confirmed: { color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20", dot: "bg-emerald-400", key: "sales.statusConfirmed" },
  refunded: { color: "bg-red-500/10 text-red-400 border-red-500/20", dot: "bg-red-400", key: "sales.statusRefunded" },
  disputed: { color: "bg-orange-500/10 text-orange-400 border-orange-500/20", dot: "bg-orange-400", key: "sales.statusDisputed" },
  resolved: { color: "bg-violet-500/10 text-violet-400 border-violet-500/20", dot: "bg-violet-400", key: "sales.statusResolved" },
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const cfg = statusColors[status] || statusColors.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-medium ${cfg.color}`}>
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {t(cfg.key)}
    </span>
  );
}

function SaleCard({
  sale,
  role,
  pendingJob,
  onConfirm,
  network,
  onChat,
}: {
  sale: import("../types").Sale;
  role: "seller" | "buyer";
  pendingJob?: import("../services/delayedSigning").DelayedSigningJob;
  onConfirm?: (id: string) => void;
  network: import("../types").NetworkType;
  onChat?: (sale: import("../types").Sale) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="group rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-5 transition-all duration-200 hover:border-gray-700/60 hover:shadow-lg hover:shadow-emerald-500/[0.02]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono text-gray-500">
              {role === "seller" ? t("sales.saleLabel", { id: sale.id.slice(0, 10) }) : t("sales.purchaseLabel", { id: sale.id.slice(0, 10) })}
            </span>
            {sale.txId && (
              <a href={`${getExplorerUrl(network)}/transactions/${sale.txId}`}
                target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-emerald-400/70 hover:text-emerald-400 transition-colors">
                {t("common.tx")} <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
              </a>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight bg-gradient-to-r from-emerald-400 to-emerald-300 bg-clip-text text-transparent">
              {sale.price}
              <span className="text-sm font-medium text-gray-500 ml-1">{t("common.use")}</span>
            </span>
            <StatusBadge status={sale.status} />
          </div>
          {sale.listing && (
            <p className="mt-1.5 text-sm text-gray-500 truncate">{sale.listing.title}</p>
          )}
          <p className="mt-1 text-[11px] text-gray-600">
            {(() => { const d = new Date(Number(sale.createdAt)); return isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }); })()}
          </p>
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          {role === "seller" && sale.status === "pending" && pendingJob && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 tabular-nums">
                  {t("sales.timeRemaining", { hours: Math.ceil(getTimeRemaining(pendingJob) / 3600000) })}
                </span>
                <button onClick={() => onConfirm?.(sale.id)}
                  className="rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02] active:scale-[0.98]">
                  {t("sales.btnConfirm")}
                </button>
              </div>
              <div className="h-1 w-24 rounded-full bg-gray-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500/50 transition-all duration-1000"
                  style={{ width: `${(getTimeRemaining(pendingJob) / (24 * 60 * 60 * 1000)) * 100}%` }}
                />
              </div>
            </>
          )}
          {onChat && (
            <button onClick={() => onChat(sale)}
              className="text-[11px] text-gray-600 hover:text-emerald-400 transition-colors flex items-center gap-1">
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
              {t("sales.chat")}
            </button>
          )}
        </div>
      </div>
      {sale.status === "confirmed" && <ReviewsSection sale={sale} myAddress={sale.sellerAddress} />}
    </div>
  );
}

export { SaleCard };

export function Sales() {
  const { t } = useTranslation();
  const sales = useAppStore((s) => s.sales);
  const updateSale = useAppStore((s) => s.updateSale);
  const { connected, address, network } = useWalletStore();
  const [pendingJobs, setPendingJobs] = useState(getPendingJobs());
  const [tab, setTab] = useState<"seller" | "buyer">("seller");
  const [chatSale, setChatSale] = useState<import("../types").Sale | null>(null);

  useEffect(() => {
    restoreJobs();
    const interval = setInterval(() => {
      setPendingJobs(getPendingJobs());
    }, 10000);
    const unsubscribe = onSigningExpired((saleId) => {
      updateSale(saleId, { status: "refunded" });
    });
    return () => {
      clearInterval(interval);
      unsubscribe();
    };
  }, [updateSale]);

  const handleConfirmSale = async (saleId: string) => {
    if (!address) return;
    const success = await confirmSale(saleId, address);
    if (success) {
      updateSale(saleId, { status: "confirmed", confirmedAt: Date.now() });
    }
  };

  const mySalesAsSeller = sales.filter((s) => s.sellerAddress === address);
  const mySalesAsBuyer = sales.filter((s) => s.buyerAddress === address);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">{t("sales.title")}</h1>
        <p className="mt-2 text-sm text-gray-500 max-w-md mx-auto">
          {t("sales.subtitle")}
        </p>
      </div>

      {connected ? (
        <>
          <div className="mb-8 flex justify-center gap-1 rounded-xl border border-gray-800/60 bg-gray-900/50 p-1 w-fit">
            <button onClick={() => setTab("seller")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 ${
                tab === "seller" ? "bg-gray-800 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"
              }`}>
              {t("sales.asSeller")}
              {mySalesAsSeller.length > 0 && (
                <span className="ml-1.5 text-xs text-gray-500">({mySalesAsSeller.length})</span>
              )}
            </button>
            <button onClick={() => setTab("buyer")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 ${
                tab === "buyer" ? "bg-gray-800 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"
              }`}>
              {t("sales.asBuyer")}
              {mySalesAsBuyer.length > 0 && (
                <span className="ml-1.5 text-xs text-gray-500">({mySalesAsBuyer.length})</span>
              )}
            </button>
          </div>

          {tab === "seller" && (
            <section className="animate-fade-in">
              {mySalesAsSeller.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
                    <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{t("sales.emptySellerTitle")}</h3>
                  <p className="mt-1 text-xs text-gray-500">{t("sales.emptySellerDesc")}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {mySalesAsSeller.map((sale) => (
                    <SaleCard
                      key={sale.id}
                      sale={sale}
                      role="seller"
                      pendingJob={pendingJobs.find((j) => j.saleId === sale.id)}
                      onConfirm={handleConfirmSale}
                      network={network}
                      onChat={setChatSale}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === "buyer" && (
            <section className="animate-fade-in">
              {mySalesAsBuyer.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
                    <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{t("sales.emptyBuyerTitle")}</h3>
                  <p className="mt-1 text-xs text-gray-500">{t("sales.emptyBuyerDesc")}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {mySalesAsBuyer.map((sale) => (
                    <SaleCard key={sale.id} sale={sale} role="buyer" network={network} onChat={setChatSale} />
                  ))}
                </div>
              )}
            </section>
          )}

          {chatSale && address && (
            <ChatBox sale={chatSale} myAddress={address} onClose={() => setChatSale(null)} />
          )}
        </>
      ) : (
        <div className="relative overflow-hidden rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900/30 to-gray-950/30 p-12 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
            <svg className="h-7 w-7 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-white">{t("sales.connectTitle")}</h3>
          <p className="mt-2 text-sm text-gray-500 max-w-xs mx-auto">
            {t("sales.connectDesc")}
          </p>
        </div>
      )}
    </main>
  );
}
