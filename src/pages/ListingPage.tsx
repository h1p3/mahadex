import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useWalletStore } from "../store/walletStore";
import { useEvmWalletStore } from "../store/evmWalletStore";
import { useAppStore } from "../store/appStore";
import { PaymentSelector } from "../components/PaymentSelector";
import { ReviewsSection } from "../components/ReviewsSection";
import { getListing } from "../services/api";
import { trackView } from "../services/ads";
import type { Listing } from "../types";

export function ListingPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { connected, address } = useWalletStore();
  const evm = useEvmWalletStore();
  const listings = useAppStore((s) => s.listings);
  const addSale = useAppStore((s) => s.addSale);

  const [listing, setListing] = useState<Listing | null>(
    () => listings.find((l) => l.id === id) || null
  );
  const [loading, setLoading] = useState(!listing);
  const [buyingListing, setBuyingListing] = useState<Listing | null>(null);

  useEffect(() => {
    if (listing) return;
    let cancelled = false;
    (async () => {
      const data = await getListing(id!);
      if (cancelled) return;
      if (data) {
        setListing(data);
        trackView(data.id, data.assetClass);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [id, listing]);

  const handleBuy = (l: Listing) => {
    if (!connected || !address) {
      alert(t("common.pleaseConnectWallet"));
      return;
    }
    setBuyingListing(l);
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

  const isSeller = address === listing?.sellerAddress;

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
        <p className="mt-4 text-gray-500">{t("listingPage.loading")}</p>
      </main>
    );
  }

  if (!listing) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
          <svg className="h-8 w-8 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
        </div>
        <h1 className="mb-2 text-3xl font-extrabold text-white">{t("listingPage.notFound")}</h1>
        <p className="text-gray-500 mb-6">{t("listingPage.notFoundDesc")}</p>
        <button onClick={() => navigate("/")}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02]">
          {t("common.goHome")}
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <button onClick={() => navigate(-1)}
        className="mb-6 inline-flex items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-900/50 px-3 py-1.5 text-sm text-gray-400 transition-all hover:border-gray-700 hover:text-white">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        {t("listingPage.back")}
      </button>

      <div className="grid gap-8 lg:grid-cols-5">
        <div className="lg:col-span-3">
          {listing.imageUrl ? (
            <div className="overflow-hidden rounded-2xl border border-gray-800/60">
              <img src={listing.imageUrl} alt={listing.title}
                className="w-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-gray-800 bg-gray-900/50">
              <svg className="h-12 w-12 text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.41a2.25 2.25 0 013.182 0l2.909 2.91m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
              </svg>
            </div>
          )}
        </div>

        <div className="lg:col-span-2">
          <div className="rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-900/50 p-6">
            {listing.assetClass && (
              <span className="mb-3 inline-block rounded-lg bg-gray-800/80 px-2.5 py-1 text-xs font-medium text-gray-400 border border-gray-700/50 capitalize">
                {listing.assetClass}
              </span>
            )}

            <h1 className="text-2xl font-bold text-white mb-3">{listing.title}</h1>

            <p className="mb-6 text-sm leading-relaxed text-gray-400">
              {listing.description || t("listingCard.noDescription")}
            </p>

            <div className="mb-6 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight bg-gradient-to-r from-emerald-400 to-emerald-300 bg-clip-text text-transparent">
                {listing.price}
              </span>
              <span className="text-sm font-medium text-gray-500">{t("common.use")}</span>
            </div>

            {listing.jurisdiction && (
              <div className="mb-4 flex items-center gap-2 text-sm text-gray-500">
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                </svg>
                {listing.jurisdiction}
              </div>
            )}

            <div className="mb-6 flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-800 border border-gray-700/50">
                <span className="text-xs font-bold text-gray-500">{t("listingCard.sellerAvatar")}</span>
              </div>
              <div>
                <span className="text-xs text-gray-500">{t("listingPage.seller")}</span>
                <p className="text-sm text-gray-400 font-mono">{listing.sellerAddress.slice(0, 8)}...{listing.sellerAddress.slice(-6)}</p>
              </div>
            </div>

            <div className="mb-4 text-xs text-gray-600">
              {t("listingPage.listedOn")} {(() => { const d = new Date(Number(listing.createdAt)); return isNaN(d.getTime()) ? "" : d.toLocaleDateString(); })()}
            </div>

            {!isSeller && (connected || evm.connected) && (
              <button onClick={() => handleBuy(listing)}
                className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02] active:scale-[0.98]">
                {t("listingCard.buyWith")}
              </button>
            )}

            {!connected && !evm.connected && !isSeller && (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-800 bg-gray-800/20 px-4 py-3">
                <svg className="h-3.5 w-3.5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                <span className="text-xs text-gray-600">{t("listingCard.connectToPurchase")}</span>
              </div>
            )}

            {isSeller && (
              <div className="flex items-center justify-center gap-2 rounded-xl bg-gray-800/30 px-4 py-2.5 border border-gray-800/50">
                <span className="text-xs text-gray-500 font-medium">{t("listingCard.yourListing")}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8">
        <ReviewsSection sellerAddress={listing.sellerAddress} />
      </div>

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
