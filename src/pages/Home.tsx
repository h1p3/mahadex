import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAppStore } from "../store/appStore";
import { Link } from "react-router-dom";
import { useWalletStore } from "../store/walletStore";
import { useEvmWalletStore } from "../store/evmWalletStore";
import { ListingCard } from "../components/ListingCard";
import { PaymentSelector } from "../components/PaymentSelector";
import { checkHealth, getListings, getSales } from "../services/api";
import { trackView, trackClick } from "../services/ads";
import type { Listing } from "../types";

export function Home() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const listings = useAppStore((s) => s.listings);
  const sales = useAppStore((s) => s.sales);
  const addSale = useAppStore((s) => s.addSale);
  const loadListings = useAppStore((s) => s.loadListings);
  const loadSales = useAppStore((s) => s.loadSales);
  const { connected, address } = useWalletStore();

  const stats = [
    { label: t("home.zeroFees"), desc: t("home.listForFree") },
    { label: t("home.escrowProtected"), desc: t("home.fundsLocked") },
    { label: t("home.onChainProof"), desc: t("home.nftReceiptMinted") },
  ];

  const [buyingListing, setBuyingListing] = useState<Listing | null>(null);
  const [dbStatus, setDbStatus] = useState<"connecting" | "ready" | "offline">("connecting");

  const totalVolume = sales.reduce((sum, s) => sum + parseFloat(s.price || "0"), 0);
  const activeCount = listings.length;
  const saleCount = sales.filter((s) => s.status === "confirmed").length;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await checkHealth();
      if (cancelled) return;
      if (!ok) {
        setDbStatus("offline");
        return;
      }
      setDbStatus("ready");
      const [remoteListings, remoteSales] = await Promise.all([
        getListings(), getSales(),
      ]);
      if (cancelled) return;
      if (remoteListings.length > 0) {
        const existingIds = new Set(
          useAppStore.getState().listings.map((l) => l.id)
        );
        const newOnes = remoteListings.filter((l) => !existingIds.has(l.id));
        if (newOnes.length > 0) {
          loadListings([...useAppStore.getState().listings, ...newOnes]);
        }
      }
      if (remoteSales.length > 0) {
        const existingIds = new Set(
          useAppStore.getState().sales.map((s) => s.id)
        );
        const newOnes = remoteSales.filter((s) => !existingIds.has(s.id));
        if (newOnes.length > 0) {
          loadSales([...useAppStore.getState().sales, ...newOnes]);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [loadListings, loadSales]);

  // Track views for promoted listings displayed on page
  useEffect(() => {
    if (listings.length === 0) return;
    const promoted = listings.filter((l) => l.isPromoted);
    promoted.forEach((l) => trackView(l.id, l.assetClass));
  }, [listings]);

  const handleBuy = (listing: Listing) => {
    if (!connected || !address) {
      alert(t("home.pleaseConnectFirst"));
      return;
    }
    setBuyingListing(listing);
  };

  const handleView = (listing: Listing) => {
    trackClick(listing.id, listing.assetClass);
    navigate(`/listing/${listing.id}`);
  };

  const handleEscrowCreated = (txId: string, saleId: string) => {
    if (buyingListing) {
      addSale({
        id: saleId,
        listingId: buyingListing.id,
        listing: buyingListing,
        buyerAddress: address!,
        sellerAddress: buyingListing.sellerAddress,
        mediatorAddress: buyingListing.acceptedMediators[0] || "",
        price: buyingListing.price,
        txId,
        status: "pending",
        createdAt: Date.now(),
      });
      setBuyingListing(null);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <section className="relative mb-14 overflow-hidden rounded-3xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-8 sm:p-12 lg:p-16">
        <div className="pointer-events-none absolute -inset-px opacity-50">
          <div className="absolute -left-32 -top-32 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
          <div className="absolute -right-32 -bottom-32 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />
        </div>
          <div className="relative flex flex-col items-center text-center">
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {t("home.statusLive")}
            </div>
            <h1 className="bg-gradient-to-br from-white via-white to-gray-400 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl lg:text-6xl">
              {t("home.heroTitle1")}
              <br />
              <span className="bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
                {t("home.heroTitle2")}
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-gray-400 sm:text-lg">
              {t("home.heroDescription")}
            </p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
              <Link to="/create"
                className="group inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/25 transition-all duration-200 hover:shadow-emerald-500/35 hover:scale-[1.02] active:scale-[0.98]">
                {t("common.createListing")}
                <svg className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
              </Link>
              {listings.length > 0 && (
                <a href="#listings"
                  className="inline-flex items-center gap-2 rounded-xl border border-gray-700/50 bg-gray-800/50 px-7 py-3.5 text-sm font-medium text-gray-300 transition-all duration-200 hover:border-gray-600 hover:bg-gray-800">
                  {t("home.browseListings")}
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </a>
              )}
            </div>

            <div className="mt-12 grid mx-auto w-full max-w-lg grid-cols-3 gap-3">
              {[
                { value: activeCount.toString(), label: t("home.statListings") },
                { value: totalVolume > 0 ? `${totalVolume.toFixed(1)}` : "0", label: t("home.statVolume"), suffix: totalVolume > 0 ? " USE" : "" },
                { value: saleCount.toString(), label: t("home.statSales") },
              ].map((stat, i) => (
                <div key={stat.label}
                  className="animate-fade-in rounded-xl border border-gray-800/60 bg-gray-900/50 p-4 text-center backdrop-blur-sm"
                  style={{ animationDelay: `${i * 100}ms`, animationFillMode: "backwards" }}>
                  <div className="text-2xl font-bold text-white sm:text-3xl tabular-nums">
                    {stat.value}{stat.suffix || ""}
                  </div>
                  <div className="mt-1 text-xs text-gray-500">{stat.label}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-center gap-1.5">
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${
                dbStatus === "ready" ? "bg-emerald-400" : dbStatus === "connecting" ? "bg-yellow-400 animate-pulse" : "bg-gray-600"
              }`} />
              <span className="text-[11px] text-gray-600 tracking-wide">
                {dbStatus === "ready" ? t("home.apiConnected") : dbStatus === "connecting" ? t("home.apiConnecting") : t("home.apiOffline")}
              </span>
            </div>
          </div>
        </section>

      {listings.length > 0 && (
        <section className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-white" id="listings">{t("home.sectionListings")}</h2>
              <p className="mt-1 text-sm text-gray-500">{t("home.itemsAvailable", { count: activeCount })}</p>
            </div>
            <Link to="/create"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-2 text-sm font-medium text-gray-400 transition-all hover:border-gray-700 hover:text-white">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              {t("home.newListing")}
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing, i) => (
              <div key={listing.id}
                className="animate-slide-up"
                style={{ animationDelay: `${i * 80}ms`, animationFillMode: "backwards" }}>
                <ListingCard
                  listing={listing}
                  onBuy={handleBuy}
                  onView={handleView}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {listings.length === 0 && (
        <section className="mb-8 animate-fade-in">
          <div className="relative overflow-hidden rounded-2xl border border-dashed border-gray-800 bg-gray-900/30 p-16">
            <div className="pointer-events-none absolute inset-0 opacity-[0.03]"
              style={{ backgroundImage: "radial-gradient(circle at 25% 25%, #34d399 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
            <div className="relative flex flex-col items-center text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/10">
                <svg className="h-8 w-8 text-emerald-400/80" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0l-3-3m3 3l3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold text-white">{t("home.emptyTitle")}</h3>
              <p className="mt-3 text-sm text-gray-500 max-w-sm leading-relaxed">
                {t("home.emptyDescription")}
              </p>
              <Link to="/create"
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-500/20 transition-all duration-200 hover:shadow-emerald-500/30 hover:scale-[1.02] active:scale-[0.98]">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                {t("home.emptyCta")}
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="border-t border-gray-800/50 pt-12">
        <div className="grid gap-6 sm:grid-cols-3">
          {stats.map((stat, i) => (
            <div key={stat.label}
              className="animate-slide-up rounded-xl border border-gray-800/50 bg-gray-900/30 p-6 text-center backdrop-blur-sm"
              style={{ animationDelay: `${i * 120}ms`, animationFillMode: "backwards" }}>
              <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 border border-emerald-500/5">
                {i === 0 ? (
                  <svg className="h-5 w-5 text-emerald-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.078.879 4.249 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : i === 1 ? (
                  <svg className="h-5 w-5 text-emerald-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5 text-emerald-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z" />
                  </svg>
                )}
              </div>
              <h3 className="text-sm font-semibold text-white">{stat.label}</h3>
              <p className="mt-1.5 text-xs text-gray-500 leading-relaxed">{stat.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-14 border-t border-gray-800/30 py-8 text-center text-xs text-gray-600">
        {t("brand.tagline")}
      </footer>

      {buyingListing && (
        <PaymentSelector
          listing={buyingListing}
          onClose={() => setBuyingListing(null)}
          onEscrowCreated={handleEscrowCreated}
        />
      )}
    </main>
  );
}
