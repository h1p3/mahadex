import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Listing } from "../types";
import { useWalletStore } from "../store/walletStore";
import { useEvmWalletStore } from "../store/evmWalletStore";
import { generateId } from "../utils/id";
import { createEscrowTransaction } from "../services/ergo";
import { createDelayedSigningJob } from "../services/delayedSigning";
import { ERC20_ABI, EVM_TOKENS, EVM_TOKENS_TESTNET } from "../types/evm";
import { createPublicClient, http } from "viem";
import { bsc, polygon } from "viem/chains";
import { BSC_RPC, POLYGON_RPC } from "../config";
import type { EvmChain } from "../types/evm";
import { ErgoPayModal } from "./ErgoPayModal";

interface Props {
  listing: Listing;
  onClose: () => void;
  onEscrowCreated: (txId: string, saleId: string) => void;
}

type Step = "select" | "processing" | "success" | "error";

export function PaymentSelector({ listing, onClose, onEscrowCreated }: Props) {
  const [showErgopayModal, setShowErgopayModal] = useState(false);
  const { t } = useTranslation();
  const { address: ergoAddress, network } = useWalletStore();
  const evm = useEvmWalletStore();
  const [step, setStep] = useState<Step>("select");
  const [error, setError] = useState<string | null>(null);
  const [txId, setTxId] = useState<string | null>(null);
  const [ergopayReq, setErgopayReq] = useState<{ requestId: string; qrContent: string; ergopayUrl: string } | null>(null);

  const isTestnet = network === "testnet";
  const tokens = isTestnet ? EVM_TOKENS_TESTNET : EVM_TOKENS;

  const handlePayWithErgoPay = async () => {
    if (!ergoAddress) return;
    setStep("processing");
    setError(null);
    try {
      const mediatorAddr = listing.acceptedMediators[0] || "";
      const res = await fetch("/api/ergopay/build-escrow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyerAddress: ergoAddress,
          sellerAddress: listing.sellerAddress,
          mediatorAddress: mediatorAddr,
          price: listing.price,
          network,
        }),
      });
      const data = await res.json();
      if (!data.requestId) throw new Error(data.error || "Failed to build transaction");
      setErgopayReq({ requestId: data.requestId, qrContent: data.qrContent, ergopayUrl: data.ergopayUrl });
      setStep("select");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initiate ErgoPay");
      setStep("error");
    }
  };

  const handleErgopayPaymentSuccess = (result: { txId?: string }) => {
    if (result.txId) {
      const saleId = generateId();
      setTxId(result.txId);
      onEscrowCreated(result.txId, saleId);
    }
    setErgopayReq(null);
    setStep("success");
  };

  const handlePayWithErgo = async () => {
    if (!ergoAddress) return;
    setStep("processing");
    setError(null);
    try {
      const mediatorAddr = listing.acceptedMediators[0] || "";
      const result = await createEscrowTransaction(
        ergoAddress,
        listing.sellerAddress,
        mediatorAddr,
        listing.price,
        network,
        ""
      );
      const saleId = generateId();
      setTxId(result.txId);
      await createDelayedSigningJob(
        {
          id: saleId,
          listingId: listing.id,
          listing,
          buyerAddress: ergoAddress,
          sellerAddress: listing.sellerAddress,
          mediatorAddress: mediatorAddr,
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

  const handlePayWithEvm = async (chain: EvmChain, tokenKey: string) => {
    if (!evm.address) return;
    setStep("processing");
    setError(null);

    try {
      const token = tokens[tokenKey];
      const chainConfig = chain === "bsc" ? bsc : polygon;
      const rpc = chain === "bsc" ? BSC_RPC : POLYGON_RPC;

      const client = createPublicClient({ chain: chainConfig, transport: http(rpc) });
      const decimals = await client.readContract({
        address: token.address,
        abi: ERC20_ABI,
        functionName: "decimals",
      }) as number;

      const amountWei = BigInt(Math.floor(parseFloat(listing.price) * 10 ** decimals));

      const txHash = await window.ethereum?.request({
        method: "eth_sendTransaction",
        params: [{
          from: evm.address,
          to: token.address,
          data: "0xa9059cbb" + // transfer(address,uint256)
            listing.sellerAddress.slice(2).padStart(64, "0") +
            amountWei.toString(16).padStart(64, "0"),
          value: "0x0",
        }],
      });

      if (!txHash) throw new Error("Transaction rejected");

      const saleId = generateId();
      setTxId(txHash as string);

      // Register payment on backend
      await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          saleId,
          chain,
          token: token.symbol,
          amount: listing.price,
          fromAddress: evm.address,
          toAddress: listing.sellerAddress,
          txHash,
        }),
      });

      onEscrowCreated(txHash as string, saleId);
      setStep("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction failed");
      setStep("error");
    }
  };

  const amountDisplay = listing.priceUsd || listing.price;
  const currencyDisplay = listing.priceUsd ? "$" : "⧫";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in">
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-950 shadow-2xl shadow-black/50">
        <div className="pointer-events-none absolute -inset-px opacity-30">
          <div className="absolute -left-20 -top-20 h-40 w-40 rounded-full bg-emerald-500/10 blur-3xl" />
          <div className="absolute -right-20 -bottom-20 h-40 w-40 rounded-full bg-cyan-500/10 blur-3xl" />
        </div>

        <button onClick={onClose}
          className="absolute right-4 top-4 z-10 flex h-7 w-7 items-center justify-center rounded-lg bg-gray-800/80 text-gray-500 transition-colors hover:bg-gray-700 hover:text-white border border-gray-700/50">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        {step === "select" && (
          <div className="relative p-6 animate-slide-up">
            <div className="mb-5">
              <h2 className="text-xl font-bold text-white">Select Payment Method</h2>
              <p className="mt-1 text-sm text-gray-500">Choose how to pay for this item</p>
            </div>

            <div className="mb-6 rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-800/50 to-gray-900/50 p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-semibold text-white text-sm">{listing.title}</h3>
                  <p className="mt-1 text-2xl font-bold tracking-tight bg-gradient-to-r from-emerald-400 to-emerald-300 bg-clip-text text-transparent">
                    {currencyDisplay}{amountDisplay}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {/* USE (Ergo) — requires Nautilus */}
              {ergoAddress && (
                <button onClick={handlePayWithErgo}
                  className="group w-full rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-3.5 text-left transition-all duration-200 hover:scale-[1.01] shadow-lg shadow-emerald-500/20">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 font-bold text-sm text-white">U</div>
                      <div>
                        <span className="block text-sm font-semibold text-white">USE (Ergo)</span>
                        <span className="block text-xs text-white/60">{amountDisplay} USE via Nautilus</span>
                      </div>
                    </div>
                    <svg className="h-4 w-4 text-white/50" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </div>
                </button>
              )}

              {/* ErgoPay (Mobile) */}
              {ergoAddress && (
                <button onClick={handlePayWithErgoPay}
                  className="group w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-5 py-3.5 text-left transition-all duration-200 hover:border-gray-700/60 hover:bg-gray-800/80">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/10">
                        <svg className="h-5 w-5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5z" />
                        </svg>
                      </div>
                      <div>
                        <span className="block text-sm font-medium text-gray-200">ErgoPay (Mobile)</span>
                        <span className="block text-xs text-gray-500">{amountDisplay} USE — scan with mobile wallet</span>
                      </div>
                    </div>
                    <svg className="h-4 w-4 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </div>
                </button>
              )}

              {/* USDT on BSC — requires Trust Wallet */}
              {evm.connected && evm.chain === "bsc" && (
                <button onClick={() => handlePayWithEvm("bsc", isTestnet ? "tusdt-bsc" : "usdt-bsc")}
                  className="group w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-5 py-3.5 text-left transition-all duration-200 hover:border-gray-700/60 hover:bg-gray-800/80">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-green-500/10 text-sm font-bold text-green-400">$</div>
                      <div>
                        <span className="block text-sm font-medium text-gray-200">USDT (BSC)</span>
                        <span className="block text-xs text-gray-500">{amountDisplay} USDT via Trust Wallet</span>
                      </div>
                    </div>
                    <svg className="h-4 w-4 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </div>
                </button>
              )}

              {/* USDC on Polygon — requires Trust Wallet */}
              {evm.connected && evm.chain === "polygon" && (
                <button onClick={() => handlePayWithEvm("polygon", isTestnet ? "tusdc-polygon" : "usdc-polygon")}
                  className="group w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-5 py-3.5 text-left transition-all duration-200 hover:border-gray-700/60 hover:bg-gray-800/80">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-500/10 text-sm font-bold text-purple-400">$</div>
                      <div>
                        <span className="block text-sm font-medium text-gray-200">USDC (Polygon)</span>
                        <span className="block text-xs text-gray-500">{amountDisplay} USDC via Trust Wallet</span>
                      </div>
                    </div>
                    <svg className="h-4 w-4 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </div>
                </button>
              )}

              {!ergoAddress && !evm.connected && (
                <div className="rounded-xl border border-dashed border-gray-800 bg-gray-800/20 p-4 text-center">
                  <p className="text-sm text-gray-500">Connect a wallet to pay</p>
                  <p className="text-xs text-gray-600 mt-1">Use Nautilus (Ergo) or Trust Wallet (BSC/Polygon)</p>
                </div>
              )}
            </div>
          </div>
        )}

        {step === "processing" && (
          <div className="relative p-6 py-16 text-center animate-fade-in">
            <div className="mx-auto mb-5 h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 border border-emerald-500/10 flex items-center justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-emerald-500/30 border-t-emerald-400" />
            </div>
            <p className="text-lg font-semibold text-white">Processing Payment</p>
            <p className="mt-2 text-sm text-gray-500">Please confirm the transaction in your wallet</p>
          </div>
        )}

        {step === "success" && (
          <div className="relative p-6 py-12 text-center animate-slide-up">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-500/10 border border-emerald-500/20">
              <svg className="h-8 w-8 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white">Payment Sent!</h2>
            <p className="mt-2 text-sm text-gray-400 max-w-xs mx-auto">
              Your payment has been submitted. Track the status in your sales page.
            </p>
            {txId && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/10 bg-emerald-500/5 px-4 py-2">
                <span className="text-xs font-mono text-emerald-400/80">TX: {txId.slice(0, 16)}...</span>
              </div>
            )}
            <button onClick={onClose}
              className="mt-6 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25">
              Done
            </button>
          </div>
        )}

        {step === "error" && (
          <div className="relative p-6 py-12 text-center animate-slide-up">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/20 to-red-500/10 border border-red-500/20">
              <svg className="h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-white">Payment Failed</h2>
            <p className="mt-2 text-sm text-red-400/80 max-w-xs mx-auto">{error || "An error occurred during payment"}</p>
            <div className="mt-6 flex justify-center gap-3">
              <button onClick={() => setStep("select")}
                className="rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15">
                Try Again
              </button>
              <button onClick={onClose}
                className="rounded-xl border border-gray-700/50 bg-gray-800/50 px-5 py-2.5 text-sm font-medium text-gray-300">
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {ergopayReq && (
        <ErgoPayModal
          type="pay"
          requestId={ergopayReq.requestId}
          qrContent={ergopayReq.qrContent}
          ergopayUrl={ergopayReq.ergopayUrl}
          onSuccess={handleErgopayPaymentSuccess}
          onClose={() => setErgopayReq(null)}
        />
      )}
    </div>
  );
}
