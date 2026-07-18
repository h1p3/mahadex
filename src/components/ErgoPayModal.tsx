import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import QRCode from "qrcode";

type ErgoPayType = "auth" | "pay";

interface Props {
  type: ErgoPayType;
  requestId: string;
  qrContent: string;
  ergopayUrl: string;
  onSuccess: (result: { token?: string; address?: string; txId?: string }) => void;
  onClose: () => void;
}

export function ErgoPayModal({ type, requestId, qrContent, ergopayUrl, onSuccess, onClose }: Props) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"pending" | "ready" | "submitted" | "expired" | "failed">("pending");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    QRCode.toCanvas(canvasRef.current, qrContent, {
      width: 280,
      margin: 2,
      color: { dark: "#ffffff", light: "#03071200" },
    });
  }, [qrContent]);

  useEffect(() => {
    const statusEndpoint = type === "auth"
      ? `/api/ergopay/auth/status/${requestId}`
      : `/api/ergopay/pay/status/${requestId}`;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 180; // 6 minutes at 2s interval

    const poll = async () => {
      if (cancelled || attempts >= maxAttempts) {
        if (!cancelled) setStatus("expired");
        return;
      }
      attempts++;
      try {
        const res = await fetch(statusEndpoint);
        if (!res.ok) throw new Error("Poll failed");
        const data = await res.json();
        if (cancelled) return;

        if (type === "auth" && data.status === "ready" && data.token) {
          setStatus("ready");
          onSuccess({ token: data.token, address: data.address });
          return;
        }
        if (type === "pay" && (data.status === "submitted" || data.status === "confirmed") && data.txId) {
          setStatus("submitted");
          onSuccess({ txId: data.txId });
          return;
        }
        if (data.status === "failed" || data.status === "expired") {
          setStatus(data.status);
          return;
        }

        setTimeout(poll, 2000);
      } catch {
        if (!cancelled) setTimeout(poll, 2000);
      }
    };

    poll();
    return () => { cancelled = true; };
  }, [type, requestId, onSuccess]);

  const statusLabel = {
    pending: t("ergopay.waiting"),
    ready: t("ergopay.success"),
    submitted: t("ergopay.submitted"),
    expired: t("ergopay.expired"),
    failed: t("ergopay.failed"),
  }[status];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in">
      <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-950 shadow-2xl shadow-black/50">
        <button onClick={onClose}
          className="absolute right-4 top-4 z-10 flex h-7 w-7 items-center justify-center rounded-lg bg-gray-800/80 text-gray-500 hover:bg-gray-700 hover:text-white border border-gray-700/50">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="p-6 text-center">
          <h2 className="text-xl font-bold text-white mb-1">
            {type === "auth" ? t("ergopay.authTitle") : t("ergopay.payTitle")}
          </h2>
          <p className="text-sm text-gray-500 mb-6">
            {type === "auth" ? t("ergopay.authDesc") : t("ergopay.payDesc")}
          </p>

          <div className="mx-auto mb-5 flex justify-center">
            <div className="rounded-2xl bg-black/40 p-4 border border-gray-800/60 inline-flex">
              <canvas ref={canvasRef} className="rounded-lg" />
            </div>
          </div>

          {status === "pending" && (
            <div className="flex items-center justify-center gap-2 mb-4">
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
              <span className="text-sm text-gray-400">{statusLabel}</span>
            </div>
          )}

          {(status === "ready" || status === "submitted") && (
            <div className="mb-4">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-emerald-500/10 border border-emerald-500/20">
                <svg className="h-6 w-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-emerald-400">{statusLabel}</p>
            </div>
          )}

          {(status === "failed" || status === "expired") && (
            <div className="mb-4">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/20 to-red-500/10 border border-red-500/20">
                <svg className="h-6 w-6 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <p className="text-sm text-red-400">{statusLabel}</p>
              {error && <p className="text-xs text-gray-500 mt-1">{error}</p>}
            </div>
          )}

          <div className="mt-4 rounded-xl bg-gray-800/30 border border-gray-800/40 p-3">
            <p className="text-[11px] text-gray-500 leading-relaxed">
              {t("ergopay.instruction")}
            </p>
          </div>

          {type === "auth" && (
            <a href={ergopayUrl} target="_blank" rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-gray-800/50 px-3 py-2 text-xs text-gray-400 border border-gray-700/50 hover:border-gray-600 hover:text-gray-300 transition-colors">
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
              </svg>
              {t("ergopay.openLink")}
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
