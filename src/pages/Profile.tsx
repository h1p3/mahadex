import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useWalletStore } from "../store/walletStore";
import { useAppStore } from "../store/appStore";
import { getExplorerUrl } from "../config";
import { fetchLastTransactions, fetchTokenBalances } from "../services/ergoChain";
import type { ErgoTransaction, ErgoTokenBalance } from "../services/ergoChain";
import { SaleCard, StatusBadge } from "./Sales";
import { ChatBox } from "../components/ChatBox";

const TABS = ["transactions", "sales", "purchases"] as const;
type Tab = (typeof TABS)[number];

function BalanceRow({ token, network }: { token: ErgoTokenBalance; network: string }) {
  const explorerUrl = getExplorerUrl(network as any);
  const decimals = token.decimals || 0;
  const divisor = BigInt(10) ** BigInt(decimals);
  const whole = BigInt(token.amount) / divisor;
  const remainder = BigInt(token.amount) % divisor;
  const formatted = decimals > 0
    ? `${whole.toLocaleString()}.${remainder.toString().padStart(decimals, "0").slice(0, Math.min(decimals, 6))}`
    : whole.toLocaleString();
  return (
    <a href={`${explorerUrl}/token/${token.tokenId}`} target="_blank" rel="noopener noreferrer"
      className="flex items-center justify-between rounded-lg border border-gray-800/60 bg-gray-900/30 px-3 py-2 text-sm transition-colors hover:border-gray-700/60">
      <span className="text-gray-400">{token.name || token.tokenId.slice(0, 8)}</span>
      <span className="font-mono text-white tabular-nums">{formatted}</span>
    </a>
  );
}

function TxCard({ tx, address, explorerUrl }: { tx: ErgoTransaction; address: string; explorerUrl: string }) {
  const isOutgoing = tx.inputs.some((i) => i.address === address);
  const dir = isOutgoing ? "out" : "in";
  const ts = new Date(tx.timestamp);
  return (
    <a href={`${explorerUrl}/transactions/${tx.id}`} target="_blank" rel="noopener noreferrer"
      className="block rounded-xl border border-gray-800/60 bg-gradient-to-b from-gray-900/80 to-gray-950/80 p-4 transition-all duration-200 hover:border-gray-700/60 hover:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${dir === "out" ? "bg-red-400" : "bg-emerald-400"}`} />
            <span className={`text-xs font-semibold ${dir === "out" ? "text-red-400" : "text-emerald-400"}`}>
              {dir === "out" ? "Sent" : "Received"}
            </span>
            <span className="text-xs text-gray-600">{ts.toLocaleDateString()} {ts.toLocaleTimeString()}</span>
          </div>
          <p className="mt-1.5 text-sm font-mono text-gray-500 truncate">{tx.id.slice(0, 30)}...</p>
          {tx.outputs.filter((o) => o.address === address).length > 0 && (
            <p className="mt-1 text-xs text-gray-600">
              Amount: {(tx.outputs.filter((o) => o.address === address).reduce((s, o) => s + BigInt(o.value), 0n) / 1000000000n).toString()} ERG
            </p>
          )}
        </div>
        <span className="text-[11px] text-gray-600">#{tx.height}</span>
      </div>
    </a>
  );
}

export default function Profile() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { connected, address, useBalance, network } = useWalletStore();
  const sales = useAppStore((s) => s.sales);
  const updateSale = useAppStore((s) => s.updateSale);

  const tabParam = searchParams.get("tab");
  const activeTab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : "transactions";

  const setTab = (tab: Tab) => setSearchParams({ tab });

  const [txs, setTxs] = useState<ErgoTransaction[]>([]);
  const [tokens, setTokens] = useState<ErgoTokenBalance[]>([]);
  const [loadingChain, setLoadingChain] = useState(false);

  useEffect(() => {
    if (!connected || !address) return;
    setLoadingChain(true);
    Promise.all([
      fetchLastTransactions(address, network, 3),
      fetchTokenBalances(address, network),
    ]).then(([txsData, tokensData]) => {
      setTxs(txsData);
      setTokens(tokensData);
    }).finally(() => setLoadingChain(false));
  }, [connected, address, network]);

  const mySales = sales.filter((s) => s.sellerAddress === address);
  const myPurchases = sales.filter((s) => s.buyerAddress === address);

  const explorerUrl = getExplorerUrl(network);

  if (!connected) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
          <svg className="h-7 w-7 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-white">{t("profile.connectTitle")}</h2>
        <p className="mt-1 text-sm text-gray-500">{t("profile.connectDesc")}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-400 font-bold text-gray-950 shadow-lg shadow-emerald-500/20">
            {address!.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">{t("profile.title")}</h1>
            <a href={`${explorerUrl}/addresses/${address}`} target="_blank" rel="noopener noreferrer"
              className="text-xs font-mono text-gray-500 hover:text-emerald-400 transition-colors">
              {address!.slice(0, 8)}...{address!.slice(-6)}
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
          {tokens.slice(0, 8).map((token) => (
            <BalanceRow key={token.tokenId} token={token} network={network} />
          ))}
        </div>
      </div>

      <div className="mb-6 flex gap-1 rounded-xl border border-gray-800/60 bg-gray-900/50 p-1 w-fit">
        {TABS.map((tab) => (
          <button key={tab} onClick={() => setTab(tab)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 ${
              activeTab === tab ? "bg-gray-800 text-white shadow-sm" : "text-gray-500 hover:text-gray-300"
            }`}>
            {t(`profile.tab.${tab}`)}
          </button>
        ))}
      </div>

      {activeTab === "transactions" && (
        <section className="animate-fade-in space-y-3">
          {loadingChain ? (
            <div className="flex items-center justify-center py-12">
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
            </div>
          ) : txs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
              <p className="text-sm text-gray-500">{t("profile.noTransactions")}</p>
            </div>
          ) : (
            txs.map((tx) => (
              <TxCard key={tx.id} tx={tx} address={address!} explorerUrl={explorerUrl} />
            ))
          )}
        </section>
      )}

      {activeTab === "sales" && (
        <section className="animate-fade-in space-y-3">
          {mySales.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
                <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-white">{t("sales.emptySellerTitle")}</h3>
              <p className="mt-1 text-xs text-gray-500">{t("sales.emptySellerDesc")}</p>
            </div>
          ) : (
            mySales.map((sale) => (
              <SaleCard key={sale.id} sale={sale} role="seller" network={network} />
            ))
          )}
        </section>
      )}

      {activeTab === "purchases" && (
        <section className="animate-fade-in space-y-3">
          {myPurchases.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-800 bg-gray-900/20 p-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800/50 border border-gray-700/50">
                <svg className="h-6 w-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-white">{t("sales.emptyBuyerTitle")}</h3>
              <p className="mt-1 text-xs text-gray-500">{t("sales.emptyBuyerDesc")}</p>
            </div>
          ) : (
            myPurchases.map((sale) => (
              <SaleCard key={sale.id} sale={sale} role="buyer" network={network} />
            ))
          )}
        </section>
      )}
    </main>
  );
}