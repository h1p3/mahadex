import type { PlatformConfig, NetworkType } from "./types";

export const ERG_MAINNET = "https://api.ergoplatform.com";
export const ERG_TESTNET = "https://testnet-api.ergoplatform.com";

export const ERG_BLOCK_EXPLORER_MAINNET = "https://explorer.ergoplatform.com";
export const ERG_BLOCK_EXPLORER_TESTNET = "https://testnet.ergoplatform.com";

/** Compiled escrow contract v3 ErgoTree hex — 3-state with mediator */
export const ESCROW_CONTRACT_TREE_HEX =
  "1dc60106040005c0a386010402040204000404d80cd601b2a5730000d602c27201d603e4c6a70408d604937202d07203d605c17201d60699c1a77301d6079272057206d608e4c6a70508d609e4c6a70704d60ae4c6a70804d60bd07208d60cb2a5730200eb02eb02eb02ea02d19683020172047207eb027208d1ed937209730391a3720aea02d196830201937202720b7207eb027203d1ed937209730491a3720aea02d1968304019372097305720493c2720c720b929a7205c1720c7206e4c6a70608ea0272037208";

/** Compiled reserve contract v1 ErgoTree hex */
export const RESERVE_CONTRACT_TREE_HEX =
  "1d7402040005c0a38601d807d601b2a5730000d602c27201d603e4c6a70508d604937202d07203d605c17201d606c1a7d607e4c6a70408eb02eb02ea02d196830201720492720599720699720672057203ea02d196830201937202d0720792720599720673017207ea02d17204ea027203e4c6a70608";

/** P2S address of the escrow contract on testnet */
export const ESCROW_CONTRACT_TESTNET =
  "HFJ59LeGbs4pFvBTGw92onfqUCF8G2Szm5rgBNHxdc3mHbkosYvzZi5RJFuQLqQFvJsroLterQydue3kP7mEFgR6EW86MCPszg3R9NeWbGxUyi8m1cjjkzur8QYXnEG37Hbrrdv2kGXqBfgdH84WU3M2AhofxHDpsCfCHGPVWZx5fh56NDfomwgf8A5wXSjibQxaWPx1nF6YhcXQ9KwD5QzwQCzPBBDjFxHs3MeGsacXjZyJdejZsW7W3WxmJqzbivTfC4YgRBpuxFR3sYz6UArs3";

/** P2S address of the escrow contract on mainnet */
export const ESCROW_CONTRACT_MAINNET =
  "3ecSPJnp2u85SuvePfoQqziCdLv95Aux8NtX4BvthabAm6Nvc3kx1F7Yq9iqydtwGJ3qiWLBSebT1QgBNWSWvzjtZX4jAzEpGwKURrE8VqZtEufNXkwB5cpiEviDHub7nJn4ZDc5Lw1ex9EkiQsYp2o14RqQHS71hV4BZEzD7pxwqnsYpbkzRTGYcSQ8Q4PXJxg1N9b7ykZcm4qhHDvGjx92bGBVJHQgBcxadZ38dauMQHwjvQPenxb9ojSncPVm4fF8VyPQTMCGxrQFBZmWZnemP";

/** P2S address of the reserve contract on testnet */
export const RESERVE_CONTRACT_TESTNET =
  "4vpwU3oaE7BYHqh9obqmQjQq2s6X1Vay1Frim3FouiFZVXNXFHUfWSNjocS1yca9iYN3cbSYiJbFK6r5kyata3jsYm87RwQY7gnFXsmCRea36cBMgNqG8o1hXuEsdHteomK3YMZztiJuLRoYKFbgWfQoEkgV4vMcMWaY49LS";

/** P2S address of the reserve contract on mainnet */
export const RESERVE_CONTRACT_MAINNET =
  "e8PSBf4AXN16RY4rhf35oYycMhTM7jHaMgRGmSTQjEYLUbsv274yWfm4tkri9fuwKrx76atj7mvGEmgNnXuX1J3dmLBDWimXWTKSKktED1DwzKAvesL3fRuA5nPzwHkJxc9y3JhGr7trpmVmkBkiK1SGDyD3P8GHJ5VvZUz";

/** Platform fee wallet — update to real address before mainnet */
export const PLATFORM_WALLET_MAINNET = "9platformMainnetWalletAddressHere";
export const PLATFORM_WALLET_TESTNET = "3platformTestnetWalletAddressHere";

export const TESTNET_CONFIG: PlatformConfig = {
  escrowContractAddress: ESCROW_CONTRACT_TESTNET,
  reserveContractAddress: RESERVE_CONTRACT_TESTNET,
  platformWallet: PLATFORM_WALLET_TESTNET,
  feeBp: 50,                    // 0.5% total fee
  mediatorFeeBp: 5000,          // 50% of fee_total goes to mediator
  sellerReservePercent: 10,     // 10% of planned sales volume
  claimByBlocks: 100,           // seller has ~100 blocks to claim shipment
  inspectionWindowBlocks: 720,  // ~24h for buyer to inspect
  signingWindowBlocks: 720,     // unchanged
  mediationWindowBlocks: 360,   // ~12h for mediator to rule
};

export const MAINNET_CONFIG: PlatformConfig = {
  escrowContractAddress: ESCROW_CONTRACT_MAINNET,
  reserveContractAddress: RESERVE_CONTRACT_MAINNET,
  platformWallet: PLATFORM_WALLET_MAINNET,
  feeBp: 50,
  mediatorFeeBp: 5000,
  sellerReservePercent: 10,
  claimByBlocks: 200,
  inspectionWindowBlocks: 1440, // ~48h
  signingWindowBlocks: 1440,
  mediationWindowBlocks: 720,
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

export const WC_PROJECT_ID = import.meta.env.VITE_WC_PROJECT_ID || "";

export const BSC_RPC = "https://bsc-dataseed1.binance.org";
export const POLYGON_RPC = "https://polygon-rpc.com";
export const BSC_TESTNET_RPC = "https://data-seed-prebsc-1-s1.binance.org:8545";
export const POLYGON_AMOY_RPC = "https://rpc-amoy.polygon.technology";

export const USE_TOKEN_ID = "a55b8735ed1a99e46c2c89f8994aacdf4b1109bdcf682f1e5b34479c6e392669";
export const USE_DECIMALS = 3;

export const NANO_ERG = 1_000_000_000;
export const MINER_FEE_NANO = 1_100_000;

/** Compute total fee in nanoERG */
export function computeFee(priceNano: bigint, feeBp: number): bigint {
  return (priceNano * BigInt(feeBp)) / 10000n;
}

/** Split fee_total into mediator and platform shares */
export function splitFee(feeTotal: bigint, mediatorFeeBp: number): { mediator: bigint; platform: bigint } {
  const mediator = (feeTotal * BigInt(mediatorFeeBp)) / 10000n;
  return { mediator, platform: feeTotal - mediator };
}
