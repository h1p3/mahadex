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

export function Sales() {
  const sales = useAppStore((s) => s.sales);
  const updateSale = useAppStore((s) => s.updateSale);
  const { connected, address, network } = useWalletStore();
  const [pendingJobs, setPendingJobs] = useState(getPendingJobs());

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
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="mb-8 text-3xl font-bold text-white">Sales</h1>

      {connected ? (
        <div className="space-y-8">
          <section>
            <h2 className="mb-4 text-xl font-semibold text-gray-300">
              As Seller ({mySalesAsSeller.length})
            </h2>
            {mySalesAsSeller.length === 0 ? (
              <p className="text-gray-500">No sales yet.</p>
            ) : (
              <div className="space-y-3">
                {mySalesAsSeller.map((sale) => {
                  const pending = pendingJobs.find((j) => j.saleId === sale.id);
                  return (
                    <div
                      key={sale.id}
                      className="flex items-center justify-between rounded-lg border border-gray-800 bg-gray-900 p-4"
                    >
                      <div className="flex-1">
                        <p className="text-sm text-gray-400">
                          Sale #{sale.id.slice(0, 8)}
                          {sale.txId && (
                            <a
                              href={`${getExplorerUrl(network)}/transactions/${sale.txId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-2 text-emerald-400 hover:underline"
                            >
                              Tx ↗
                            </a>
                          )}
                        </p>
                        <p className="text-lg font-bold text-emerald-400">
                          {sale.price} ERG
                        </p>
                        {sale.listing && (
                          <p className="text-xs text-gray-500">
                            {sale.listing.title}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            sale.status === "confirmed"
                              ? "bg-green-900/50 text-green-400"
                              : sale.status === "refunded"
                              ? "bg-red-900/50 text-red-400"
                              : "bg-yellow-900/50 text-yellow-400"
                          }`}
                        >
                          {sale.status}
                        </span>

                        {sale.status === "pending" && pending && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-500">
                              {Math.ceil(getTimeRemaining(pending) / 3600000)}h
                              remaining
                            </span>
                            <button
                              onClick={() => handleConfirmSale(sale.id)}
                              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-600"
                            >
                              Confirm
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-4 text-xl font-semibold text-gray-300">
              As Buyer ({mySalesAsBuyer.length})
            </h2>
            {mySalesAsBuyer.length === 0 ? (
              <p className="text-gray-500">No purchases yet.</p>
            ) : (
              <div className="space-y-3">
                {mySalesAsBuyer.map((sale) => (
                  <div
                    key={sale.id}
                    className="flex items-center justify-between rounded-lg border border-gray-800 bg-gray-900 p-4"
                  >
                    <div className="flex-1">
                      <p className="text-sm text-gray-400">
                        Purchase #{sale.id.slice(0, 8)}
                        {sale.txId && (
                          <a
                            href={`${getExplorerUrl(network)}/transactions/${sale.txId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 text-emerald-400 hover:underline"
                          >
                            Tx ↗
                          </a>
                        )}
                      </p>
                      <p className="text-lg font-bold text-white">
                        {sale.price} ERG
                      </p>
                      {sale.listing && (
                        <p className="text-xs text-gray-500">
                          {sale.listing.title}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          sale.status === "confirmed"
                            ? "bg-green-900/50 text-green-400"
                            : sale.status === "refunded"
                            ? "bg-red-900/50 text-red-400"
                            : "bg-yellow-900/50 text-yellow-400"
                        }`}
                      >
                        {sale.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-12 text-center">
          <p className="text-gray-500">Connect your wallet to view sales.</p>
        </div>
      )}
    </main>
  );
}
