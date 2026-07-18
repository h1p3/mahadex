import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { Listing } from "../types";
import { useWalletStore } from "../store/walletStore";
import { generateId } from "../utils/id";
import {
  createEscrowTransaction,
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
  const { t } = useTranslation();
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
      const mediatorAddr = listing.acceptedMediators[0] || "";
      const result = await createEscrowTransaction(
        address,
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
          buyerAddress: address,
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

        {step === "method" && (
          <div className="relative p-6 animate-slide-up">
            <div className="mb-5">
              <h2 className="text-xl font-bold text-white">{t("fiatModal.title")}</h2>
              <p className="mt-1 text-sm text-gray-500">{t("fiatModal.subtitle")}</p>
            </div>

            <div className="mb-6 rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-800/50 to-gray-900/50 p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-semibold text-white text-sm">{listing.title}</h3>
                  <p className="mt-1 text-2xl font-bold tracking-tight bg-gradient-to-r from-emerald-400 to-emerald-300 bg-clip-text text-transparent">
                    {listing.price}
                    <span className="text-sm font-medium text-gray-500 ml-1">{t("common.use")}</span>
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 border border-emerald-500/10">
                  <svg className="h-5 w-5 text-emerald-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                  </svg>
                </div>
              </div>
              {fiatQuote && (
                <p className="mt-3 text-xs text-gray-600 border-t border-gray-800/50 pt-3">
                  {t("fiatModal.fiatPrice", { price: fiatQuote.fee > 0 ? (parseFloat(listing.price) * 2 + fiatQuote.fee).toFixed(2) : "2.00" })}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <button onClick={handleBuyWithERG}
                className="group w-full rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-3.5 text-left transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                      <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.078.879 4.249 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-sm font-semibold text-white">{t("fiatModal.optionPayWithUse")}</span>
                      <span className="block text-xs text-white/60">{t("fiatModal.optionPayWithUseDesc")}</span>
                    </div>
                  </div>
                  <svg className="h-4 w-4 text-white/50 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </div>
              </button>

              <button onClick={handleBuyWithFiat}
                className="group w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-5 py-3.5 text-left transition-all duration-200 hover:border-gray-700/60 hover:bg-gray-800/80">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-700/50">
                      <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-sm font-medium text-gray-200">{t("fiatModal.optionCreditCard")}</span>
                      <span className="block text-xs text-gray-500">{t("fiatModal.optionCreditCardDesc")}</span>
                    </div>
                  </div>
                  <svg className="h-4 w-4 text-gray-600 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </div>
              </button>

              <button onClick={handleBuyWithVolt}
                className="group w-full rounded-xl border border-gray-800/60 bg-gray-800/50 px-5 py-3.5 text-left transition-all duration-200 hover:border-gray-700/60 hover:bg-gray-800/80">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-700/50">
                      <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-sm font-medium text-gray-200">{t("fiatModal.optionBankTransfer")}</span>
                      <span className="block text-xs text-gray-500">{t("fiatModal.optionBankTransferDesc")}</span>
                    </div>
                  </div>
                  <svg className="h-4 w-4 text-gray-600 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </div>
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-gray-800/40 bg-gray-900/50 p-3">
              <div className="flex items-start gap-2.5">
                <svg className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400/70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
                <p className="text-xs text-gray-500 leading-relaxed">
                  <strong className="text-gray-400">{t("fiatModal.escrowLabel")}</strong> {t("fiatModal.escrowText")}
                </p>
              </div>
            </div>
          </div>
        )}

        {step === "processing" && (
          <div className="relative p-6 py-16 text-center animate-fade-in">
            <div className="mx-auto mb-5 h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-cyan-500/10 border border-emerald-500/10 flex items-center justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-emerald-500/30 border-t-emerald-400" />
            </div>
            <p className="text-lg font-semibold text-white">{t("fiatModal.processingTitle")}</p>
            <p className="mt-2 text-sm text-gray-500">{t("fiatModal.processingDesc")}</p>
            <div className="mt-6 flex justify-center gap-1">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-gray-700 animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-gray-700 animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-gray-700 animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        )}

        {step === "success" && (
          <div className="relative p-6 py-12 text-center animate-slide-up">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-500/10 border border-emerald-500/20">
              <svg className="h-8 w-8 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white">{t("fiatModal.successTitle")}</h2>
            <p className="mt-2 text-sm text-gray-400 max-w-xs mx-auto">
              {t("fiatModal.successDesc")}
            </p>
            {txId && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/10 bg-emerald-500/5 px-4 py-2">
                <span className="text-xs font-mono text-emerald-400/80">{t("fiatModal.successTx", { txId: txId.slice(0, 16) })}</span>
              </div>
            )}
            <button onClick={onClose}
              className="mt-6 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02] active:scale-[0.98]">
              {t("common.done")}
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
            <h2 className="text-xl font-bold text-white">{t("fiatModal.errorTitle")}</h2>
            <p className="mt-2 text-sm text-red-400/80 max-w-xs mx-auto">{t("fiatModal.errorFallback", { message: error || t("fiatModal.errorDesc") })}</p>
            <div className="mt-6 flex justify-center gap-3">
              <button onClick={() => setStep("method")}
                className="rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 hover:scale-[1.02] active:scale-[0.98]">
                {t("common.tryAgain")}
              </button>
              <button onClick={onClose}
                className="rounded-xl border border-gray-700/50 bg-gray-800/50 px-5 py-2.5 text-sm font-medium text-gray-300 transition-all duration-200 hover:border-gray-600 hover:bg-gray-800">
                {t("common.cancel")}
              </button>
            </div>
          </div>
        )}

        <div id="volt-container" className="hidden" />
      </div>
    </div>
  );
}