import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NetworkType } from "../types";

interface WalletStore {
  connected: boolean;
  address: string | null;
  balance: string | null;
  network: NetworkType;
  connecting: boolean;
  connect: (silent?: boolean) => Promise<void>;
  disconnect: () => void;
  refreshBalance: () => Promise<void>;
  setNetwork: (n: NetworkType) => void;
}

let balanceInterval: ReturnType<typeof setInterval> | null = null;

export const useWalletStore = create<WalletStore>()(
  persist(
    (set, get) => ({
      connected: false,
      address: null,
      balance: null,
      network: "testnet",
      connecting: false,

      connect: async (silent?: boolean) => {
        const nautilus = window.ergoConnector?.nautilus;
        if (!nautilus) {
          alert("Please install Nautilus Wallet: https://nautiluswallet.io/");
          return;
        }
        set({ connecting: true });
        try {
          const conn = await nautilus.connect(silent ? { silent: true } : undefined);
          const used = await conn.wallet.getUsedAddresses();
          if (used.length === 0) {
            set({ connecting: false });
            return;
          }

          const address = used[0];
          let balance: string | null = null;
          try {
            const raw = await window.ergo?.get_balance();
            balance = raw ?? null;
          } catch { /* ok */ }

          set({ connected: true, address, balance, connecting: false });

          if (balanceInterval) clearInterval(balanceInterval);
          balanceInterval = setInterval(() => get().refreshBalance(), 30_000);
        } catch (err) {
          console.error("Wallet connect failed:", err);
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

// Auto-reconnect on module load — runs once when this module is first imported
(async function tryAutoReconnect() {
  const state = useWalletStore.getState();
  if (!state.connected || !state.address) return;

  // Wait a moment for the wallet to be ready
  await new Promise((r) => setTimeout(r, 500));

  try {
    const isConnected = await window.ergoConnector?.nautilus.isConnected();
    if (isConnected) {
      state.refreshBalance();
      return;
    }
    // Silent reconnect
    try {
      await useWalletStore.getState().connect(true);
    } catch {
      useWalletStore.getState().disconnect();
    }
  } catch {
    useWalletStore.getState().disconnect();
  }
})();
