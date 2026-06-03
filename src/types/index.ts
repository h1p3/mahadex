export interface Listing {
  id: string;
  title: string;
  description: string;
  price: string;
  sellerAddress: string;
  imageUrl?: string;
  imageCid?: string;
  createdAt: number;
  cid?: string;
  assetClass?: string;
  jurisdiction?: string;
}

export interface Sale {
  id: string;
  listingId: string;
  listing?: Listing;
  buyerAddress: string;
  sellerAddress: string;
  price: string;
  nftId?: string;
  txId?: string;
  status: "pending" | "confirmed" | "refunded" | "expired";
  escrowBoxId?: string;
  createdAt: number;
  confirmedAt?: number;
}

export interface EscrowParams {
  listingId: string;
  price: string;
  sellerAddress: string;
  buyerAddress: string;
  timeLockBlocks: number;
}

export type NetworkType = "mainnet" | "testnet";

export interface WalletState {
  connected: boolean;
  address: string | null;
  balance: string | null;
  network: NetworkType;
  connecting: boolean;
  connect: (silent?: boolean) => Promise<void>;
  disconnect: () => void;
  refreshBalance: () => Promise<void>;
}

export type AppState = {
  listings: Listing[];
  sales: Sale[];
  network: NetworkType;
  setNetwork: (n: NetworkType) => void;
  addListing: (listing: Listing) => void;
  removeListing: (id: string) => void;
  updateListing: (id: string, updates: Partial<Listing>) => void;
  addSale: (sale: Sale) => void;
  updateSale: (id: string, updates: Partial<Sale>) => void;
};

export interface PlatformConfig {
  escrowContractAddress: string;
  platformWallet: string;
  feePercentBp: number;
  signingWindowBlocks: number;
}

declare global {
  interface Window {
    ergo?: {
      get_used_addresses: () => Promise<string[]>;
      get_balance: () => Promise<string>;
      get_current_height: () => Promise<number>;
      get_utxos: () => Promise<Array<{ boxId: string; value: string; assets: Array<{ tokenId: string; amount: string }>; ergoTree: string; creationHeight: number }>>;
      sign_tx: (tx: unknown) => Promise<unknown>;
      submit_tx: (tx: unknown) => Promise<string>;
    };
    ergoConnector?: {
      nautilus: {
        connect: (n?: { silent: boolean }) => Promise<{ wallet: { getUsedAddresses: () => Promise<string[]> } }>;
        isConnected: () => Promise<boolean>;
        disconnect: () => Promise<void>;
      };
    };
  }
}
