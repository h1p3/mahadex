import { useState, useEffect } from "react";
import type { Listing } from "../types";
import { useWalletStore } from "../store/walletStore";
import { useAppStore } from "../store/appStore";
import {
  createEscrowTransaction,
  mintNFTToBuyer,
} from "../services/ergo";
import { createDelayedSigningJob } from "../services/delayedSigning";
import {
  generateBanxaWidgetUrl,
  getBanxaQuote,
  initVoltWidget,
} from "../services/fiatOnRamp";

interface Props {
  listing: Listing;
  onClose: () => void;
  onEscrowCreated: (txId: string, saleId: string) => void;
}

type Step = "method" | "processing" | "success" | "error";

export function FiatModal({ listing, onClose, onEscrowCreated }: Props) {
  const { address, network } = useWalletStore();
  const [step, setStep] = useState<Step>("method");
  const [error, setError] = useState<string | null>(null);
  const [txId, setTxId] = useState<string | null>(null);
  const [fiatQuote, setFiatQuote] = useState<{
    cryptoAmount: number;
    fee: number;
  } | null>(null);

  useEffect(() => {
    getBanxaQuote(parseFloat(listing.price), "USD").then(setFiatQuote);
  }, [listing.price]);

  const handleBuyWithERG = async () => {
    if (!address) return;
    setStep("processing");
    setError(null);

    try {
      const result = await createEscrowTransaction(
        address,
        listing.sellerAddress,
        listing.price,
        network
      );

      const saleId = crypto.randomUUID();
      setTxId(result.txId);

      // Create delayed signing job for seller (24h window)
      await createDelayedSigningJob(
        {
          id: saleId,
          listingId: listing.id,
          listing,
          buyerAddress: address,
          sellerAddress: listing.sellerAddress,
          price: listing.price,
          txId: result.txId,
          status: "pending",
          escrowBoxId: result.boxId,
          createdAt: Date.now(),
        },
        result.boxId
      );

      onEscrowCreated(result.txId, saleId);
      setStep("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction failed");
      setStep("error");
    }
  };

  const handleBuyWithFiat = () => {
    if (!address) return;

    const url = generateBanxaWidgetUrl({
      walletAddress: address,
      currency: "USD",
      fiatAmount: parseFloat(listing.price) * (fiatQuote?.cryptoAmount || 1),
      cryptoCurrency: "ERG",
    });

    window.open(url, "_blank");
    onClose();
  };

  const handleBuyWithVolt = () => {
    if (!address) return;
    initVoltWidget("volt-container", {
      walletAddress: address,
      currency: "USD",
      fiatAmount: 0,
      cryptoCurrency: "ERG",
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-gray-700 bg-gray-900 p-6 shadow-2xl">
        {step === "method" && (
          <>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Complete Purchase</h2>
              <button
                onClick={onClose}
                className="text-gray-500 transition hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="mb-6 rounded-xl border border-gray-700 bg-gray-800 p-4">
              <h3 className="font-semibold text-white">{listing.title}</h3>
              <p className="mt-1 text-2xl font-bold text-emerald-400">
                {listing.price} ERG
              </p>
              {fiatQuote && (
                <p className="mt-1 text-xs text-gray-500">
                  ~${fiatQuote.fee > 0 ? (parseFloat(listing.price) * 2 + fiatQuote.fee).toFixed(2) : "2.00"} USD
                  (Banxa fee: ${fiatQuote.fee.toFixed(2)})
                </p>
              )}
            </div>

            <div className="space-y-3">
              <button
                onClick={handleBuyWithERG}
                className="w-full rounded-xl bg-emerald-500 px-6 py-4 text-left font-medium text-white transition hover:bg-emerald-600"
              >
                <div className="flex items-center justify-between">
                  <span>Pay with ERG from wallet</span>
                  <span className="text-sm opacity-75">Instant escrow</span>
                </div>
              </button>

              <button
                onClick={handleBuyWithFiat}
                className="w-full rounded-xl border border-gray-700 bg-gray-800 px-6 py-4 text-left font-medium text-gray-300 transition hover:bg-gray-700"
              >
                <div className="flex items-center justify-between">
                  <span>Buy ERG with credit card</span>
                  <span className="text-sm opacity-75">via Banxa</span>
                </div>
              </button>

              <button
                onClick={handleBuyWithVolt}
                className="w-full rounded-xl border border-gray-700 bg-gray-800 px-6 py-4 text-left font-medium text-gray-300 transition hover:bg-gray-700"
              >
                <div className="flex items-center justify-between">
                  <span>Buy ERG with bank transfer</span>
                  <span className="text-sm opacity-75">via Volt</span>
                </div>
              </button>
            </div>

            <div className="mt-4 rounded-lg bg-gray-800/50 p-3 text-xs text-gray-500">
              <strong className="text-gray-400">Escrow protection:</strong> Funds
              are locked until the seller confirms within 24-48h. If not confirmed,
              funds are automatically refunded to your wallet.
            </div>
          </>
        )}

        {step === "processing" && (
          <div className="py-12 text-center">
            <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent" />
            <p className="text-lg font-semibold text-white">
              Creating escrow transaction...
            </p>
            <p className="mt-2 text-sm text-gray-500">
              Please confirm in your Nautilus wallet
            </p>
          </div>
        )}

        {step === "success" && (
          <div className="py-8 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 text-3xl">
              ✓
            </div>
            <h2 className="text-xl font-bold text-white">
              Escrow Created!
            </h2>
            <p className="mt-2 text-sm text-gray-400">
              Funds are locked in escrow. The seller has 24-48 hours to confirm.
            </p>
            {txId && (
              <p className="mt-3 font-mono text-xs text-emerald-400">
                Tx: {txId.slice(0, 16)}...
              </p>
            )}
            <button
              onClick={onClose}
              className="mt-6 rounded-lg bg-gray-800 px-6 py-2 text-sm text-gray-300 transition hover:bg-gray-700"
            >
              Close
            </button>
          </div>
        )}

        {step === "error" && (
          <div className="py-8 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/20 text-3xl">
              ✕
            </div>
            <h2 className="text-xl font-bold text-white">Transaction Failed</h2>
            <p className="mt-2 text-sm text-red-400">{error}</p>
            <div className="mt-4 flex justify-center gap-3">
              <button
                onClick={() => setStep("method")}
                className="rounded-lg bg-gray-800 px-6 py-2 text-sm text-gray-300 transition hover:bg-gray-700"
              >
                Try Again
              </button>
              <button
                onClick={onClose}
                className="rounded-lg bg-gray-700 px-6 py-2 text-sm text-gray-400 transition hover:bg-gray-600"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div id="volt-container" className="hidden" />
      </div>
    </div>
  );
}
