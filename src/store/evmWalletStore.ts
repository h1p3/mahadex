import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createWalletClient, custom, createPublicClient, http, getAddress, erc20Abi } from "viem";
import { bsc, polygon, bscTestnet, polygonAmoy } from "viem/chains";
import type { EvmChain } from "../types/evm";
import { EVM_CHAINS } from "../types/evm";
import { BSC_RPC, POLYGON_RPC, BSC_TESTNET_RPC, POLYGON_AMOY_RPC } from "../config";

interface EvmWalletStore {
  connected: boolean;
  address: `0x${string}` | null;
  chainId: number | null;
  chain: EvmChain | null;
  balances: Record<string, string>;
  connecting: boolean;
  connect: (chain?: EvmChain) => Promise<void>;
  disconnect: () => void;
  refreshTokenBalance: (tokenAddress: `0x${string}`, chain: EvmChain) => Promise<string | null>;
}

function getChainConfig(chain: EvmChain, testnet: boolean) {
  if (testnet) {
    return chain === "bsc"
      ? { chain: bscTestnet, rpc: BSC_TESTNET_RPC }
      : { chain: polygonAmoy, rpc: POLYGON_AMOY_RPC };
  }
  return chain === "bsc"
    ? { chain: bsc, rpc: BSC_RPC }
    : { chain: polygon, rpc: POLYGON_RPC };
}

export const useEvmWalletStore = create<EvmWalletStore>()(
  persist(
    (set, get) => ({
      connected: false,
      address: null,
      chainId: null,
      chain: null,
      balances: {},
      connecting: false,

      connect: async (chain?: EvmChain) => {
        if (!window.ethereum) {
          alert("Please install Trust Wallet or MetaMask browser extension");
          return;
        }
        set({ connecting: true });
        try {
          const [addr] = await window.ethereum.request({ method: "eth_requestAccounts" });
          const chainId = await window.ethereum.request({ method: "eth_chainId" });
          const parsedChainId = parseInt(chainId, 16);
          const resolvedChain: EvmChain = parsedChainId === 56 || parsedChainId === 97 ? "bsc" : "polygon";

          set({
            connected: true,
            address: getAddress(addr),
            chainId: parsedChainId,
            chain: resolvedChain,
            connecting: false,
          });

          window.ethereum.on("accountsChanged", ([a]: string[]) => {
            if (!a) { get().disconnect(); return; }
            set({ address: getAddress(a) });
          });
          window.ethereum.on("chainChanged", () => window.location.reload());
        } catch (err) {
          set({ connecting: false });
          console.error("[evm] connect error:", err);
        }
      },

      disconnect: () => {
        set({ connected: false, address: null, chainId: null, chain: null, balances: {} });
      },

      refreshTokenBalance: async (tokenAddress: `0x${string}`, chain: EvmChain) => {
        const { address } = get();
        if (!address) return null;
        try {
          const { rpc } = getChainConfig(chain, false);
          const client = createPublicClient({ chain: chain === "bsc" ? bsc : polygon, transport: http(rpc) });
          const balance = await client.readContract({
            address: tokenAddress,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [address],
          });
          const decimals = await client.readContract({
            address: tokenAddress,
            abi: erc20Abi,
            functionName: "decimals",
          });
          const formatted = (Number(balance) / 10 ** decimals).toFixed(decimals === 6 ? 2 : 4);
          set((s) => ({ balances: { ...s.balances, [tokenAddress]: formatted } }));
          return formatted;
        } catch {
          return null;
        }
      },
    }),
    {
      name: "mahadex-evm-wallet",
      partialize: (state) => ({
        address: state.address,
        connected: state.connected,
        chain: state.chain,
        chainId: state.chainId,
      }),
    }
  )
);
