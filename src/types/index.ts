export interface Listing {
  id: string;
  title: string;
  description: string;
  price: string;
  priceUsd?: string;
  sellerAddress: string;
  imageUrl?: string;
  imageCid?: string;
  createdAt: number;
  cid?: string;
  assetClass?: string;
  jurisdiction?: string;
  /** Seller's planned sales volume — reserve = 10% of this */
  plannedSalesVolume?: string;
  /** Mediator addresses the seller accepts */
  acceptedMediators: string[];
  /** Whether this listing is currently promoted */
  isPromoted?: boolean;
}

export interface Sale {
  id: string;
  listingId: string;
  listing?: Listing;
  buyerAddress: string;
  sellerAddress: string;
  mediatorAddress: string;
  price: string;
  nftId?: string;
  txId?: string;
  escrowBoxId?: string;
  reserveBoxId?: string;
  status: "pending" | "claimed" | "confirmed" | "refunded" | "disputed" | "resolved";
  createdAt: number;
  claimedAt?: number;
  confirmedAt?: number;
  disputedAt?: number;
  resolvedAt?: number;
}

export interface EscrowParams {
  listingId: string;
  price: string;
  sellerAddress: string;
  buyerAddress: string;
  mediatorAddress: string;
  claimByBlocks: number;
  inspectionWindowBlocks: number;
  reserveBoxId: string;
}

export interface Message {
  id: string;
  saleId: string;
  senderAddress: string;
  text: string;
  createdAt: number;
}

export interface Review {
  id: string;
  listingId: string;
  saleId: string;
  sellerAddress: string;
  reviewerAddress: string;
  rating: number; // 1-5
  text: string;
  createdAt: number;
}

export type NetworkType = "mainnet" | "testnet";

export type EscrowState = 0 | 1 | 2; // 0=Active, 1=Claimed, 2=Disputed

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
  reserveContractAddress: string;
  platformWallet: string;
  /** Total fee in basis points (e.g. 50 = 0.5%) */
  feeBp: number;
  /** Mediator's share of fee_total in basis points (e.g. 5000 = 50%) */
  mediatorFeeBp: number;
  /** Seller reserve = plannedSalesVolume * sellerReservePercent / 100 */
  sellerReservePercent: number;
  /** Max blocks before buyer can timed-refund (pre-claim) */
  claimByBlocks: number;
  /** Inspection window after seller claims (post-claim) */
  inspectionWindowBlocks: number;
  /** Max blocks before seller can timed-release (post-claim) */
  signingWindowBlocks: number;
  /** Max blocks for mediator to rule in dispute */
  mediationWindowBlocks: number;
}

declare global {
  interface Window {
    ethereum?: {
      isMetaMask?: boolean;
      isTrust?: boolean;
      request: (args: { method: string; params?: any[] }) => Promise<any>;
      on: (event: string, cb: (...args: any[]) => void) => void;
      removeListener: (event: string, cb: (...args: any[]) => void) => void;
    };
    ergo?: {
      get_balance: (tokenId?: string) => Promise<string>;
      get_change_address: () => Promise<string>;
      get_used_addresses: () => Promise<string[]>;
      get_unused_addresses: () => Promise<string[]>;
      get_utxos: (filter?: { tokens?: Array<{ tokenId: string; amount?: string }> }) => Promise<Array<{
        boxId: string;
        transactionId: string;
        index: number;
        ergoTree: string;
        creationHeight: number;
        value: string;
        assets: Array<{ tokenId: string; amount: string }>;
        additionalRegisters: Partial<Record<"R4" | "R5" | "R6" | "R7" | "R8" | "R9", string>>;
        confirmed?: boolean;
      }>>;
      get_current_height: () => Promise<number>;
      sign_tx: (tx: unknown) => Promise<unknown>;
      submit_tx: (tx: unknown) => Promise<string>;
      sign_data: (address: string, data: unknown) => Promise<string>;
    };
    ergoConnector?: {
      nautilus: {
        connect: (n?: { silent?: boolean; createErgoObject?: boolean }) => Promise<boolean>;
        isConnected: () => Promise<boolean>;
        isAuthorized: () => Promise<boolean>;
        disconnect: () => Promise<void>;
        getContext: () => Promise<any>;
      };
    };
  }
}
