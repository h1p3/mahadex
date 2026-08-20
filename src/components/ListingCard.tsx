import { useTranslation } from "react-i18next";
import type { Listing } from "../types";
import { useWalletStore } from "../store/walletStore";
import { useEvmWalletStore } from "../store/evmWalletStore";

interface Props {
  listing: Listing;
  onBuy: (listing: Listing) => void;
  onView?: (listing: Listing) => void;
}

export function ListingCard({ listing, onBuy, onView }: Props) {
  const { t } = useTranslation();
  const { address, connected } = useWalletStore();
  const evm = useEvmWalletStore();
  const walletConnected = connected || evm.connected;
  const isSeller = address === listing.sellerAddress;

  const handleClick = () => {
    if (onView) onView(listing);
  };

  return (
    <div onClick={handleClick}
      className={`group relative overflow-hidden rounded-2xl border transition-all duration-300 hover:shadow-xl ${onView ? 'cursor-pointer' : ''} ${listing.isPromoted ? 'border-amber-500/30 bg-gradient-to-b from-amber-950/20 to-gray-900/80 hover:border-amber-500/40 hover:shadow-amber-500/5' : 'border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-900/50 hover:border-gray-700/80 hover:shadow-emerald-500/5'}`}>
      {listing.isPromoted && (
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 backdrop-blur-sm">
          <svg className="h-3 w-3 text-amber-400" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          <span className="text-[10px] font-semibold text-amber-300 uppercase tracking-wider">{t("ads.promoted")}</span>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 opacity-0 bg-gradient-to-b from-emerald-500/[0.03] to-transparent transition-opacity duration-300 group-hover:opacity-100" />
      {listing.imageUrl ? (
        <div className="relative overflow-hidden">
          <img src={listing.imageUrl} alt={listing.title}
            className="h-48 w-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
          <div className="absolute inset-0 bg-gradient-to-t from-gray-900 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center bg-gradient-to-br from-gray-800/50 to-gray-900/50">
          <svg className="h-10 w-10 text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.41a2.25 2.25 0 013.182 0l2.909 2.91m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
          </svg>
        </div>
      )}
      <div className="relative p-4">
        <div className="mb-2 flex items-start justify-between gap-2">
          <h3 className="text-base font-semibold text-white truncate">{listing.title}</h3>
          {listing.assetClass && (
            <span className="shrink-0 rounded-lg bg-gray-800/80 px-2 py-0.5 text-[11px] font-medium text-gray-400 border border-gray-700/50 capitalize">{listing.assetClass}</span>
          )}
        </div>
        <p className="mb-4 line-clamp-2 text-sm leading-relaxed text-gray-500">
          {listing.description || t("listingCard.noDescription")}
        </p>
        <div className="mb-4 flex items-baseline justify-between">
          <span className="text-2xl font-bold tracking-tight bg-gradient-to-r from-emerald-400 to-emerald-300 bg-clip-text text-transparent">
            {listing.price}
            <span className="text-sm font-medium text-gray-500 ml-1">{t("common.use")}</span>
          </span>
          <span className="text-[11px] text-gray-600">
            {(() => {
              const d = new Date(Number(listing.createdAt));
              console.log("[listing date]", listing.id, { createdAt: listing.createdAt, valid: !isNaN(d.getTime()), date: isNaN(d.getTime()) ? null : d.toLocaleDateString() });
              return isNaN(d.getTime()) ? "" : d.toLocaleDateString();
            })()}
          </span>
        </div>
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gray-800 border border-gray-700/50">
            <span className="text-[9px] font-bold text-gray-500">S</span>
          </div>
          <span className="text-xs text-gray-600 font-mono">{listing.sellerAddress.slice(0, 6)}...{listing.sellerAddress.slice(-4)}</span>
        </div>
        {!isSeller && walletConnected && (
          <button onClick={(e) => { e.stopPropagation(); onBuy(listing); }}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02] active:scale-[0.98]">
            {t("listingCard.buyWith")}
          </button>
        )}
        {!walletConnected && !isSeller && (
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
  );
}
