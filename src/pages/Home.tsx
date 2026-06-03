import { useState, useEffect } from "react";
import { useAppStore } from "../store/appStore";
import { useWalletStore } from "../store/walletStore";
import { ListingCard } from "../components/ListingCard";
import { FiatModal } from "../components/FiatModal";
import { initOrbitDB, getListingsFromOrbitDB } from "../services/orbitdb";
import type { Listing } from "../types";

export function Home() {
  const listings = useAppStore((s) => s.listings);
  const addSale = useAppStore((s) => s.addSale);
  const loadListings = useAppStore((s) => s.loadListings);
  const { connected, address } = useWalletStore();

  const [buyingListing, setBuyingListing] = useState<Listing | null>(null);
  const [dbReady, setDbReady] = useState(false);

  useEffect(() => {
    (async () => {
      const db = await initOrbitDB();
      if (db) {
        setDbReady(true);
        const remoteListings = await getListingsFromOrbitDB();
        if (remoteListings.length > 0) {
          const existingIds = new Set(
            useAppStore.getState().listings.map((l) => l.id)
          );
          const newOnes = remoteListings.filter((l) => !existingIds.has(l.id));
          if (newOnes.length > 0) {
            loadListings([...useAppStore.getState().listings, ...newOnes]);
          }
        }
      }
    })();
  }, [loadListings]);

  const handleBuy = (listing: Listing) => {
    if (!connected || !address) {
      alert("Please connect your wallet first");
      return;
    }
    setBuyingListing(listing);
  };

  const handleFiatPurchase = (listing: Listing) => {
    if (!connected || !address) {
      alert("Please connect your wallet first");
      return;
    }
    setBuyingListing(listing);
  };

  const handleEscrowCreated = (txId: string, saleId: string) => {
    if (buyingListing) {
      addSale({
        id: saleId,
        listingId: buyingListing.id,
        listing: buyingListing,
        buyerAddress: address!,
        sellerAddress: buyingListing.sellerAddress,
        price: buyingListing.price,
        txId,
        status: "pending",
        createdAt: Date.now(),
      });
      setBuyingListing(null);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <section className="mb-12 text-center">
        <h1 className="mb-4 text-5xl font-bold text-white">
          Decentralized RWA Marketplace
        </h1>
        <p className="mx-auto max-w-2xl text-lg text-gray-400">
          List for free. Buy without fees. Own with proof.
          <br />
          Built on Ergo. Powered by the people.
        </p>
        <div className="mt-4 flex items-center justify-center gap-2">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              dbReady ? "bg-emerald-400" : "bg-yellow-400 animate-pulse"
            }`}
          />
          <span className="text-xs text-gray-500">
            {dbReady ? "OrbitDB connected" : "Connecting to OrbitDB..."}
          </span>
        </div>
      </section>

      <section>
        <h2 className="mb-6 text-2xl font-bold text-white">Active Listings</h2>
        {listings.length === 0 ? (
          <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-12 text-center">
            <p className="text-gray-500">No listings yet. Create the first one!</p>
            <a
              href="/create"
              className="mt-4 inline-block rounded-lg bg-emerald-500 px-6 py-2 text-sm font-medium text-white transition hover:bg-emerald-600"
            >
              Create Listing
            </a>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                onBuy={handleBuy}
                onFiatBuy={handleFiatPurchase}
              />
            ))}
          </div>
        )}
      </section>

      {buyingListing && (
        <FiatModal
          listing={buyingListing}
          onClose={() => setBuyingListing(null)}
          onEscrowCreated={handleEscrowCreated}
        />
      )}
    </main>
  );
}
