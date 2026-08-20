import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useWalletStore } from "../store/walletStore";
import { useEvmWalletStore } from "../store/evmWalletStore";
import { useAppStore } from "../store/appStore";
import { useAuthStore } from "../store/authStore";
import { ErgoPayModal } from "./ErgoPayModal";
import { ConnectModal } from "./ConnectModal";

type ConnectStep = "select" | "ergopay" | null;

export function Header() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { connected, address, useBalance, connect, connecting, network } =
    useWalletStore();
  const evm = useEvmWalletStore();
  const listings = useAppStore((s) => s.listings);
  const { token, authenticate, authenticateEvm, clearAuth, authenticating, roles } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [connectStep, setConnectStep] = useState<ConnectStep>(null);
  const [ergopayReq, setErgopayReq] = useState<{ requestId: string; qrContent: string; ergopayUrl: string } | null>(null);
  const walletConnected = connected || evm.connected;

  useEffect(() => {
    if (!connected || !address) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        if (!window.ergoConnector?.nautilus) return;
        const isConnected = await window.ergoConnector.nautilus.isConnected();
        if (!isConnected && !cancelled) {
          const ok = await window.ergoConnector.nautilus.connect();
          if (!ok) useWalletStore.getState().disconnect();
        }
      } catch { /* Nautilus not ready yet */ }
    }, 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [connected, address]);

  useEffect(() => {
    if (!evm.connected || !evm.address || !window.ethereum || authenticating) return;
    if (token && evm.address !== useAuthStore.getState().address) {
      clearAuth(); return;
    }
    if (!token) {
      authenticateEvm(evm.address, window.ethereum, evm.chainId || 56).catch(() => {
        useEvmWalletStore.getState().disconnect();
      });
    }
  }, [evm.connected, evm.address, evm.chainId, token, authenticating, authenticateEvm, clearAuth]);

  useEffect(() => {
    if (!connected || !address || authenticating) return;
    if (token && address !== useAuthStore.getState().address) {
      clearAuth(); return;
    }
    if (!token) {
      authenticate(address).catch(() => {
        useWalletStore.getState().disconnect();
      });
    }
  }, [connected, address, token, authenticating, authenticate, clearAuth]);

  useEffect(() => {
    if (!walletConnected) clearAuth();
  }, [walletConnected, clearAuth]);

  const handleErgopayAuth = async () => {
    try {
      const res = await fetch("/api/ergopay/challenge", { method: "POST" });
      const data = await res.json();
      if (!data.requestId) throw new Error("Failed to create challenge");
      setErgopayReq({ requestId: data.requestId, qrContent: data.qrContent, ergopayUrl: data.ergopayUrl });
    } catch (err) {
      console.error("ErgoPay auth error:", err);
    }
  };

  const handleErgopaySuccess = (result: { token?: string; address?: string }) => {
    if (result.token && result.address) {
      useAuthStore.setState({ token: result.token, address: result.address, chain: "ergo", authenticating: false });
      useWalletStore.setState({ connected: true, address: result.address });
    }
    setErgopayReq(null);
    setConnectStep(null);
  };

  const displayAddress = (addr: string) =>
    `${addr.slice(0, 6)}...${addr.slice(-4)}`;

  return (
    <header className="sticky top-0 z-50 border-b border-gray-800/50 bg-gray-950/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="group flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-400 font-bold text-gray-950 shadow-lg shadow-emerald-500/20 transition-transform duration-300 group-hover:scale-105">
            M
          </div>
          <span className="text-xl font-bold text-white tracking-tight">
            M<span className="text-emerald-400">a</span>hadex
          </span>
        </Link>

          <nav className="hidden items-center gap-8 md:flex">
            <Link to="/" className="text-sm font-medium text-gray-400 transition-colors hover:text-white relative group">
              {t("common.explore")}
              <span className="absolute -bottom-1 left-0 h-px w-0 bg-emerald-400 transition-all duration-300 group-hover:w-full" />
            </Link>
            <Link to="/create" className="text-sm font-medium text-gray-400 transition-colors hover:text-white relative group">
              {t("common.createListing")}
              <span className="absolute -bottom-1 left-0 h-px w-0 bg-emerald-400 transition-all duration-300 group-hover:w-full" />
            </Link>
            <Link to="/profile?tab=sales" className="text-sm font-medium text-gray-400 transition-colors hover:text-white relative group">
              {t("common.sales")}
              <span className="absolute -bottom-1 left-0 h-px w-0 bg-emerald-400 transition-all duration-300 group-hover:w-full" />
            </Link>
            <Link to="/mediators" className="text-sm font-medium text-gray-400 transition-colors hover:text-white relative group">
              Mediators
              <span className="absolute -bottom-1 left-0 h-px w-0 bg-emerald-400 transition-all duration-300 group-hover:w-full" />
            </Link>
            <Link to="/votes" className="text-sm font-medium text-gray-400 transition-colors hover:text-white relative group">
              Votes
              <span className="absolute -bottom-1 left-0 h-px w-0 bg-emerald-400 transition-all duration-300 group-hover:w-full" />
            </Link>
            <Link to="/ads" className="text-sm font-medium text-gray-400 transition-colors hover:text-white relative group">
              {t("common.advertise")}
              <span className="absolute -bottom-1 left-0 h-px w-0 bg-amber-400 transition-all duration-300 group-hover:w-full" />
            </Link>
            {roles.isAdmin && (
              <Link to="/admin/targeting" className="text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300 relative group">
                {t("common.admin")}
                <span className="absolute -bottom-1 left-0 h-px w-0 bg-cyan-400 transition-all duration-300 group-hover:w-full" />
              </Link>
            )}
            <span className="text-sm text-gray-600 tabular-nums">
              <span className="text-emerald-400/80 font-medium">{listings.length}</span> {t("common.listings")}
            </span>
          </nav>

        <div className="flex items-center gap-2">
          <select value={i18n.language?.split("-")[0] ?? "en"} onChange={(e) => i18n.changeLanguage(e.target.value)}
            className="rounded-lg border border-gray-800 bg-gray-900/80 px-3 py-1.5 text-xs text-gray-400 transition-colors hover:border-gray-700 hover:text-gray-300 outline-none">
            {["en", "ru", "zh", "hi", "es", "ar", "fr", "pt", "de", "ja"].map((code) => (
              <option key={code} value={code}>{t(`languages.${code}`)}</option>
            ))}
          </select>

          {/* EVM / Trust Wallet */}
          <button
            onClick={() => evm.connected ? navigate("/profile") : evm.connect("bsc")}
            disabled={evm.connecting}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-all duration-200 outline-none ${
              evm.connected
                ? "bg-blue-900/30 text-blue-300 border border-blue-700/50"
                : "bg-gray-800/50 text-gray-400 border border-gray-700/50 hover:border-blue-600/50 hover:text-blue-300"
            } disabled:opacity-50`}>
            {evm.connecting ? (
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-300/30 border-t-blue-300" />
            ) : evm.connected ? (
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-full bg-blue-400" />
                {displayAddress(evm.address!)}
              </span>
            ) : (
              <>
                <svg className="h-3.5 w-3.5" viewBox="0 0 40 40" fill="none">
                  <rect width="40" height="40" rx="8" fill="#1A7BFF"/>
                  <path d="M20 8l12 7-4.5 3L20 14 12.5 18 8 15l12-7z" fill="white"/>
                  <path d="M20 14l7.5 4L20 22l-7.5-4 7.5-4z" fill="white" opacity="0.6"/>
                  <path d="M20 22l7.5-4L20 32l-7.5-14L20 22z" fill="white"/>
                </svg>
                TW
              </>
            )}
          </button>

          {/* USE balance */}
          {connected && useBalance && (
            <span className="hidden sm:block text-xs font-medium text-emerald-400/90 bg-emerald-500/10 px-2.5 py-1.5 rounded-lg tabular-nums">
              {t("header.balanceUse", { balance: (parseInt(useBalance) / 1e3).toFixed(3) })}
            </span>
          )}

          {/* Connect / Profile button */}
          <button
            onClick={() => {
              if (connected || evm.connected) { navigate("/profile"); return; }
              setConnectStep("select");
            }}
            disabled={connecting}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition-all duration-200 outline-none ${
              connected || evm.connected
                ? "bg-gray-800/80 text-gray-300 border border-gray-700/50 hover:border-gray-600 hover:bg-gray-800"
                : "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/35 hover:scale-[1.02] active:scale-[0.98]"
            } disabled:opacity-50`}>
            {connecting || evm.connecting ? (
              <span className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                {t("common.connecting")}
              </span>
            ) : connected || evm.connected ? (
              t("header.walletAddress", { address: displayAddress(connected ? address! : evm.address!) })
            ) : (
              t("common.connectWallet")
            )}
          </button>

          <button onClick={() => setMobileOpen(!mobileOpen)}
            className="relative z-50 flex h-9 w-9 items-center justify-center rounded-lg md:hidden text-gray-400 hover:text-white hover:bg-gray-800 transition-colors">
            <div className="flex flex-col gap-1">
              <span className={`block h-0.5 w-5 bg-current rounded transition-all duration-300 ${mobileOpen ? "rotate-45 translate-y-[3px]" : ""}`} />
              <span className={`block h-0.5 w-5 bg-current rounded transition-all duration-300 ${mobileOpen ? "-rotate-45 -translate-y-[3px]" : ""}`} />
            </div>
          </button>
        </div>
      </div>

      {/* Connect modal */}
      {connectStep === "select" && (
        <ConnectModal
          onSelectNautilus={() => { connect(); setConnectStep(null); }}
          onSelectErgopay={() => { handleErgopayAuth(); setConnectStep(null); }}
          onSelectTrustWallet={() => { evm.connect("bsc"); setConnectStep(null); }}
          onClose={() => setConnectStep(null)}
        />
      )}

      {/* ErgoPay QR modal */}
      {ergopayReq && (
        <ErgoPayModal
          type="auth"
          requestId={ergopayReq.requestId}
          qrContent={ergopayReq.qrContent}
          ergopayUrl={ergopayReq.ergopayUrl}
          onSuccess={handleErgopaySuccess}
          onClose={() => setErgopayReq(null)}
        />
      )}

      {mobileOpen && (
        <div className="animate-slide-down border-t border-gray-800/50 bg-gray-950/95 backdrop-blur-xl md:hidden">
          <nav className="flex flex-col gap-1 px-4 py-4">
            <Link to="/" onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-3 text-sm font-medium text-gray-300 transition-colors hover:bg-gray-800/80 hover:text-white">{t("common.explore")}</Link>
            <Link to="/create" onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-3 text-sm font-medium text-gray-300 transition-colors hover:bg-gray-800/80 hover:text-white">{t("common.createListing")}</Link>
            <Link to="/profile?tab=sales" onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-3 text-sm font-medium text-gray-300 transition-colors hover:bg-gray-800/80 hover:text-white">{t("common.sales")}</Link>
            <Link to="/mediators" onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-3 text-sm font-medium text-gray-300 transition-colors hover:bg-gray-800/80 hover:text-white">Mediators</Link>
            <Link to="/votes" onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-3 text-sm font-medium text-gray-300 transition-colors hover:bg-gray-800/80 hover:text-white">Votes</Link>
            <Link to="/ads" onClick={() => setMobileOpen(false)}
              className="rounded-xl px-4 py-3 text-sm font-medium text-gray-300 transition-colors hover:bg-gray-800/80 hover:text-white">{t("common.advertise")}</Link>
            {roles.isAdmin && (
              <Link to="/admin/targeting" onClick={() => setMobileOpen(false)}
                className="rounded-xl px-4 py-3 text-sm font-medium text-cyan-400 transition-colors hover:bg-gray-800/80 hover:text-cyan-300">{t("common.admin")}</Link>
            )}
            <div className="mt-2 flex items-center gap-2 border-t border-gray-800/50 pt-3 px-4">
              <select value={i18n.language?.split("-")[0] ?? "en"} onChange={(e) => i18n.changeLanguage(e.target.value)}
                className="rounded-lg border border-gray-800 bg-gray-900/80 px-2.5 py-2 text-xs text-gray-400 outline-none">
                {["en", "ru", "zh", "hi", "es", "ar", "fr", "pt", "de", "ja"].map((code) => (
                  <option key={code} value={code}>{t(`languages.${code}`)}</option>
                ))}
              </select>
              {connected && useBalance && (
                <span className="text-xs font-medium text-emerald-400/90 tabular-nums">
                  {t("header.balanceUse", { balance: (parseInt(useBalance) / 1e3).toFixed(3) })}
                </span>
              )}
            </div>
            <div className="px-4 pt-1 flex gap-2">
              <button onClick={() => { evm.connected ? navigate("/profile") : evm.connect("bsc"); setMobileOpen(false); }}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-medium border transition-colors ${
                  evm.connected
                    ? "bg-blue-900/30 text-blue-300 border-blue-700/50"
                    : "bg-gray-800/50 text-gray-400 border-gray-700/50"
                }`}>
                {evm.connected ? `TW ${displayAddress(evm.address!)}` : "Trust Wallet"}
              </button>
              <button onClick={() => { handleErgopayAuth(); setMobileOpen(false); }}
                className="flex-1 rounded-xl px-3 py-2 text-xs font-medium border border-gray-700/50 bg-gray-800/50 text-gray-400 hover:border-cyan-600/50 hover:text-cyan-300 transition-colors">
                ErgoPay
              </button>
              <button onClick={() => { (connected ? navigate("/profile") : connect()); setMobileOpen(false); }}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-medium border transition-colors ${
                  connected
                    ? "bg-emerald-900/30 text-emerald-300 border-emerald-700/50"
                    : "bg-gray-800/50 text-gray-400 border-gray-700/50"
                }`}>
                {connected ? `Naut ${displayAddress(address!)}` : "Nautilus"}
              </button>
            </div>
            <div className="px-4 pt-1 text-xs text-gray-600">
              <span className="text-emerald-400/80 font-medium">{listings.length}</span> {t("header.activeListingsMobile", { count: listings.length })}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
