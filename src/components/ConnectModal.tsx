import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const check = () => setMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  return mobile;
}

function NautilusIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" />
    </svg>
  );
}

function ErgoPayIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5z" />
    </svg>
  );
}

function TrustWalletIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 40 40" fill="currentColor">
      <rect width="40" height="40" rx="8" fill="#1A7BFF"/>
      <path d="M20 8l12 7-4.5 3L20 14 12.5 18 8 15l12-7z" fill="white"/>
      <path d="M20 14l7.5 4L20 22l-7.5-4 7.5-4z" fill="white" opacity="0.6"/>
      <path d="M20 22l7.5-4L20 32l-7.5-14L20 22z" fill="white"/>
    </svg>
  );
}

interface WalletCardProps {
  icon: React.ReactNode;
  name: string;
  description: string;
  network: string;
  currency: string;
  border: string;
  hoverBorder: string;
  iconBg: string;
  iconColor: string;
  badgeBg: string;
  badgeText: string;
  onClick: () => void;
}

function WalletCard({ icon, name, description, network, currency, border, hoverBorder, iconBg, iconColor, badgeBg, badgeText, onClick }: WalletCardProps) {
  return (
    <button onClick={onClick} className={`group relative w-full rounded-xl border ${border} ${iconBg}/5 px-4 py-3.5 text-left transition-all duration-200 ${hoverBorder} hover:${iconBg}/10 hover:scale-[1.02] active:scale-[0.99]`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${iconBg}/10 group-hover:${iconBg}/20 transition-colors`}>
            <div className={iconColor}>{icon}</div>
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-gray-200 group-hover:text-white transition-colors">{name}</span>
            <span className="block text-xs text-gray-500 mt-0.5 leading-tight">{description}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={`inline-flex items-center rounded-full ${badgeBg} px-2 py-0.5 text-[10px] font-semibold ${badgeText} tracking-wide uppercase`}>{network}</span>
          <span className={`inline-flex items-center rounded-full ${badgeBg} px-2 py-0.5 text-[10px] font-semibold ${badgeText} tracking-wide`}>{currency}</span>
        </div>
      </div>
    </button>
  );
}

interface Props {
  onSelectNautilus: () => void;
  onSelectErgopay: () => void;
  onSelectTrustWallet: () => void;
  onClose: () => void;
}

export function ConnectModal({ onSelectNautilus, onSelectErgopay, onSelectTrustWallet, onClose }: Props) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="relative w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-gray-800/60 bg-gradient-to-b from-gray-900 to-gray-950 shadow-2xl shadow-black/50" onClick={(e) => e.stopPropagation()}>
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/[0.03] to-transparent pointer-events-none" />
        <button onClick={onClose} className="absolute right-4 top-4 z-10 flex h-7 w-7 items-center justify-center rounded-lg bg-gray-800/80 text-gray-500 hover:bg-gray-700 hover:text-white border border-gray-700/50 transition-colors">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="relative p-6">
          <div className="mb-5">
            <div className="flex items-center gap-2 mb-1">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-400 text-[10px] font-bold text-gray-950">M</span>
              <h2 className="text-lg font-bold text-white">{t("common.connectWallet")}</h2>
            </div>
            <p className="text-sm text-gray-500 ml-8">
              {isMobile ? "Choose your mobile wallet" : "Choose your wallet to start trading"}
            </p>
          </div>

          <div className="space-y-2.5">
            {!isMobile && (
              <WalletCard
                icon={<NautilusIcon />}
                name="Nautilus"
                description="Browser extension for Ergo"
                network="Ergo"
                currency="USE"
                border="border-emerald-800/30"
                hoverBorder="hover:border-emerald-600/50"
                iconBg="bg-emerald-500"
                iconColor="text-emerald-400"
                badgeBg="bg-emerald-500/15"
                badgeText="text-emerald-300"
                onClick={onSelectNautilus}
              />
            )}

            <WalletCard
              icon={<ErgoPayIcon />}
              name="ErgoPay"
              description={isMobile ? "Scan QR with Ergo Wallet App, Nautilus Mobile, or Terminus" : "Scan QR with mobile wallet"}
              network="Ergo"
              currency="USE"
              border="border-cyan-800/30"
              hoverBorder="hover:border-cyan-600/50"
              iconBg="bg-cyan-500"
              iconColor="text-cyan-400"
              badgeBg="bg-cyan-500/15"
              badgeText="text-cyan-300"
              onClick={onSelectErgopay}
            />

            <WalletCard
              icon={<TrustWalletIcon />}
              name="Trust Wallet"
              description={isMobile ? "Connect via mobile browser" : "Browser extension for EVM chains"}
              network="BSC / Polygon"
              currency="USDT / USDC"
              border="border-blue-800/30"
              hoverBorder="hover:border-blue-600/50"
              iconBg="bg-blue-500"
              iconColor="text-blue-400"
              badgeBg="bg-blue-500/15"
              badgeText="text-blue-300"
              onClick={onSelectTrustWallet}
            />
          </div>

          <div className="mt-5 flex items-center gap-2 rounded-xl bg-gray-800/20 border border-gray-800/40 p-3">
            <svg className="h-4 w-4 shrink-0 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              {isMobile
                ? "ErgoPay requires Ergo Wallet App, Nautilus Mobile, or Terminus. Trust Wallet works in mobile browser via WalletConnect."
                : "Nautilus is a browser extension for Ergo. Trust Wallet works on desktop via browser extension."}
            </p>
          </div>
        </div>

        <div className="border-t border-gray-800/50 px-6 py-3">
          <button onClick={onClose} className="w-full rounded-xl border border-gray-700/50 bg-gray-800/30 px-4 py-2.5 text-sm font-medium text-gray-400 transition-colors hover:border-gray-600 hover:text-gray-300 active:scale-[0.99]">
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
