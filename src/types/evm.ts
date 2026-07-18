export type EvmChain = "bsc" | "polygon";

export interface EvmWalletState {
  connected: boolean;
  address: `0x${string}` | null;
  chainId: number | null;
  chain: EvmChain | null;
  balance: string | null;
  connecting: boolean;
}

export interface EvmTokenInfo {
  chain: EvmChain;
  symbol: string;
  address: `0x${string}`;
  decimals: number;
  name: string;
}

export const EVM_CHAINS = {
  bsc: { chainId: 56, name: "BNB Smart Chain", testnetChainId: 97, testnetName: "BSC Testnet", currency: "BNB", rpc: "https://bsc-dataseed1.binance.org" },
  polygon: { chainId: 137, name: "Polygon", testnetChainId: 80002, testnetName: "Polygon Amoy", currency: "MATIC", rpc: "https://polygon-rpc.com" },
} as const;

export const EVM_TOKENS: Record<string, EvmTokenInfo> = {
  "usdt-bsc": { chain: "bsc", symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18, name: "Tether USD" },
  "usdc-polygon": { chain: "polygon", symbol: "USDC", address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6, name: "USD Coin" },
};

export const EVM_TOKENS_TESTNET: Record<string, EvmTokenInfo> = {
  "tusdt-bsc": { chain: "bsc", symbol: "tUSDT", address: "0x7ef95a0FEE0Dd31b22626fA2e10Ee6A223F8a684", decimals: 18, name: "Tether USD (test)" },
  "tusdc-polygon": { chain: "polygon", symbol: "tUSDC", address: "0x41e94Eb019C0762f529Bf6Fc2fE091d9c2cD7b0C", decimals: 6, name: "USD Coin (test)" },
};

export const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
] as const;
