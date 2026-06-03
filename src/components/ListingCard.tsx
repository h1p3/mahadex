import type { Listing } from "../types";
import { useWalletStore } from "../store/walletStore";

interface Props {
  listing: Listing;
  onBuy: (listing: Listing) => void;
  onFiatBuy: (listing: Listing) => void;
}

export function ListingCard({ listing, onBuy, onFiatBuy }: Props) {
  const { address, connected } = useWalletStore();
  const isSeller = address === listing.sellerAddress;

  return (
    <div className="overflow-hidden rounded-xl border border-gray-800 bg-gray-900 transition hover:border-gray-700 hover:shadow-lg">
      {listing.imageUrl && (
        <img
          src={listing.imageUrl}
          alt={listing.title}
          className="h-48 w-full object-cover"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
        />
      )}

      <div className="p-4">
        <div className="mb-2 flex items-start justify-between">
          <h3 className="text-lg font-semibold text-white">{listing.title}</h3>
          {listing.assetClass && (
            <span className="shrink-0 rounded-full bg-gray-800 px-2 py-0.5 text-xs text-gray-400">
              {listing.assetClass}
            </span>
          )}
        </div>

        <p className="mb-3 line-clamp-2 text-sm text-gray-400">
          {listing.description}
        </p>

        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-2xl font-bold text-emerald-400">
            {listing.price} ERG
          </span>
          <span className="text-xs text-gray-500">
            {new Date(listing.createdAt).toLocaleDateString()}
          </span>
        </div>

        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs text-gray-500">
            Seller: {listing.sellerAddress.slice(0, 8)}...
          </span>
        </div>

        {!isSeller && connected && (
          <div className="flex gap-2">
            <button
              onClick={() => onBuy(listing)}
              className="flex-1 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-600"
            >
              Buy with ERG
            </button>
            <button
              onClick={() => onFiatBuy(listing)}
              className="flex-1 rounded-lg border border-gray-700 bg-gray-800 px-4 py-2 text-sm font-medium text-gray-300 transition hover:bg-gray-700"
            >
              Buy with Fiat
            </button>
          </div>
        )}

        {!connected && !isSeller && (
          <p className="text-center text-xs text-gray-600">
            Connect wallet to purchase
          </p>
        )}
      </div>
    </div>
  );
}
