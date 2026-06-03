import type { PlatformConfig, NetworkType } from "./types";

export const ERG_MAINNET = "https://api.ergoplatform.com";
export const ERG_TESTNET = "https://testnet-api.ergoplatform.com";

export const ERG_BLOCK_EXPLORER_MAINNET = "https://explorer.ergoplatform.org";
export const ERG_BLOCK_EXPLORER_TESTNET = "https://testnet.ergoplatform.org";

/** Compiled escrow contract ErgoTree hex (same for both networks, P2S address differs) */
export const ESCROW_CONTRACT_TREE_HEX =
  "1d8c010a0400040005e40505a09c010402040205e40505a09c01040405c0a38601d802d601e4c6a70408d602c1a7eb02ea02ea02ea02ea02ea027201d193c2b2a5730000d07201d192c1b2a57301009972029d9c720273027303d193c2b2a5730400d0e4c6a70508d192c1b2a57305009d9cc1a773067307d192c1b2a57308007309d191a39a8cc7a701e4c6a70604";

/** P2S address of the escrow contract on testnet */
export const ESCROW_CONTRACT_TESTNET =
  "7ydeGcBDGs6dVFBSi13YS7c7rU4qCyd5U2dwVrx1PvcAgMDtvbrtiwBgSe6pXtVTZP5KkEwGnJqafhcRqY4HyD1LCAcLCVRv93WMXqED5LxUsCs7BnnDUmYf6SVkBCpG2oj5o781VRtf8b5tTZ7yrZBMeqJGaCP7365Ub1KWAt78SfxpobiUkaV6Wp8NgqCuQ9EMgPkM3D";

/** P2S address of the escrow contract on mainnet */
export const ESCROW_CONTRACT_MAINNET =
  "28wuPCHWz5Ai5Vi8Gr9igNxZbNkomK3UzDYWyVRZBpxc5c4yCDLxCFJ9VyEp9qWbtzfsWp6BcUXdtAvdoF3USf2vYkcHeoBMwQdba5hVw8iUpS8Hybw3E8mFy1hfKMJZCAcCXudpbNoyxbeJotkfzrMttYMKvfDsT7LUFLGNvzaMRvoqkp9i8GepTMygpkAJuuPfNbiDtC";

/** Platform fee wallet — update to real address before mainnet */
export const PLATFORM_WALLET_MAINNET = "9platformMainnetWalletAddressHere";
export const PLATFORM_WALLET_TESTNET = "3platformTestnetWalletAddressHere";

export const TESTNET_CONFIG: PlatformConfig = {
  escrowContractAddress: ESCROW_CONTRACT_TESTNET,
  platformWallet: PLATFORM_WALLET_TESTNET,
  feePercentBp: 370,
  signingWindowBlocks: 720,
};

export const MAINNET_CONFIG: PlatformConfig = {
  escrowContractAddress: ESCROW_CONTRACT_MAINNET,
  platformWallet: PLATFORM_WALLET_MAINNET,
  feePercentBp: 370,
  signingWindowBlocks: 1440,
};

export function getConfig(network: NetworkType): PlatformConfig {
  return network === "testnet" ? TESTNET_CONFIG : MAINNET_CONFIG;
}

export function getApiUrl(network: NetworkType): string {
  return network === "testnet" ? ERG_TESTNET : ERG_MAINNET;
}

export function getExplorerUrl(network: NetworkType): string {
  return network === "testnet" ? ERG_BLOCK_EXPLORER_TESTNET : ERG_BLOCK_EXPLORER_MAINNET;
}

export const NANO_ERG = 1_000_000_000;
export const MINER_FEE_NANO = 1_100_000;
