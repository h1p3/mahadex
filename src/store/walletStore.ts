import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NetworkType } from "../types";
import { USE_TOKEN_ID } from "../config";

interface WalletStore {
  connected: boolean;
  address: string | null;
  balance: string | null;
  useBalance: string | null;
  network: NetworkType;
  connecting: boolean;
  connect: (silent?: boolean) => Promise<void>;
  disconnect: () => void;
  refreshBalance: () => Promise<void>;
  setNetwork: (n: NetworkType) => void;
}

let balanceInterval: ReturnType<typeof setInterval> | null = null;

async function getWalletAddress(): Promise<string | null> {
  const ergo = window.ergo;
  if (!ergo) return null;
  try {
    const addr = await ergo.get_change_address();
    if (addr) return addr;
  } catch { /* fall through */ }
  try {
    const used = await ergo.get_used_addresses();
    if (used?.length) return used[0];
  } catch { /* fall through */ }
  try {
    const unused = await ergo.get_unused_addresses();
    if (unused?.length) return unused[0];
  } catch { /* fall through */ }
  return null;
}

export const useWalletStore = create<WalletStore>()(
  persist(
    (set, get) => ({
      connected: false,
      address: null,
      balance: null,
      useBalance: null,
      network: "mainnet",
      connecting: false,

      connect: async (silent?: boolean) => {
        try {
          for (let i = 0; i < 10; i++) {
            if (window.ergoConnector?.nautilus) break;
            await new Promise((r) => setTimeout(r, 200));
          }

          if (!window.ergoConnector?.nautilus) {
            if (!silent) alert("Please install Nautilus Wallet: https://nautiluswallet.io/");
            return;
          }

          set({ connecting: true });

          const ok = await window.ergoConnector.nautilus.connect();
          if (!ok) { set({ connecting: false }); return; }

          let ergo = window.ergo;
          for (let i = 0; i < 50 && !ergo; i++) {
            await new Promise((r) => setTimeout(r, 100));
            ergo = window.ergo;
          }
          if (!ergo) { set({ connecting: false }); return; }

          const address = await getWalletAddress();
          if (!address) { set({ connecting: false }); return; }

          let balance: string | null = null;
          let useBalance: string | null = null;
          try {
            const raw = await ergo.get_balance();
            balance = raw ?? null;
          } catch { /* ignore */ }
          try {
            const raw = await ergo.get_balance(USE_TOKEN_ID);
            useBalance = raw ?? null;
          } catch { /* ignore */ }

          set({ connected: true, address, balance, useBalance, connecting: false });

          if (balanceInterval) clearInterval(balanceInterval);
          balanceInterval = setInterval(() => get().refreshBalance(), 30_000);
        } catch (err) {
          console.error("[wallet] connect error:", err);
          set({ connecting: false });
        }
      },

      disconnect: async () => {
        try {
          await window.ergoConnector?.nautilus.disconnect();
        } catch { /* ignore */ }
        if (balanceInterval) { clearInterval(balanceInterval); balanceInterval = null; }
        set({ connected: false, address: null, balance: null });
      },

      refreshBalance: async () => {
        const { connected } = get();
        if (!connected || !window.ergo) return;
        try {
          const raw = await window.ergo.get_balance();
          if (raw) set({ balance: raw });
        } catch { /* ignore */ }
        try {
          const raw = await window.ergo.get_balance(USE_TOKEN_ID);
          if (raw) set({ useBalance: raw });
        } catch { /* ignore */ }
      },

      setNetwork: (n: NetworkType) => set({ network: n }),
    }),
    {
      name: "mahadex-wallet",
      partialize: (state) => ({
        address: state.address,
        connected: state.connected,
        network: state.network,
      }),
    }
  )
);
