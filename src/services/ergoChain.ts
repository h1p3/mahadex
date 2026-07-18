import type { NetworkType } from "../types";

export interface ErgoTokenBalance {
  tokenId: string;
  name?: string;
  amount: string;
  decimals: number;
}

export interface ErgoTransaction {
  id: string;
  height: number;
  timestamp: number;
  inputs: Array<{ address: string; value: string }>;
  outputs: Array<{ address: string; value: string; assets?: Array<{ tokenId: string; amount: string }> }>;
  totalOutput: string;
}

interface ExplorerTx {
  id: string;
  inclusionHeight: number;
  timestamp: number;
  inputs: Array<{
    address: string;
    value: number;
    outputScript: string;
  }>;
  outputs: Array<{
    address: string;
    value: number;
    assets?: Array<{ tokenId: string; amount: number; name?: string; decimals?: number }>;
  }>;
}

interface ExplorerBalance {
  confirmedTokens?: Array<{
    tokenId: string;
    amount: number;
    name?: string;
    decimals?: number;
  }>;
}

export async function fetchLastTransactions(
  address: string,
  network: NetworkType,
  limit = 3
): Promise<ErgoTransaction[]> {
  try {
    const res = await fetch(
      `/api/ergo/transactions/${address}?network=${network}&limit=${limit}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const items: ExplorerTx[] = data.items || [];
    return items.map((tx) => ({
      id: tx.id,
      height: tx.inclusionHeight,
      timestamp: tx.timestamp,
      inputs: (tx.inputs || []).map((i) => ({
        address: i.address,
        value: i.value.toString(),
      })),
      outputs: (tx.outputs || []).map((o) => ({
        address: o.address,
        value: o.value.toString(),
        assets: o.assets?.map((a) => ({
          tokenId: a.tokenId,
          amount: a.amount.toString(),
        })),
      })),
      totalOutput: (tx.outputs || []).reduce((s, o) => s + o.value, 0).toString(),
    }));
  } catch {
    return [];
  }
}

export async function fetchTokenBalances(
  address: string,
  network: NetworkType
): Promise<ErgoTokenBalance[]> {
  try {
    const res = await fetch(
      `/api/ergo/balance/${address}?network=${network}`
    );
    if (!res.ok) return [];
    const data: ExplorerBalance = await res.json();

    const tokens: ErgoTokenBalance[] = [];
    if (data.confirmedTokens) {
      for (const t of data.confirmedTokens) {
        tokens.push({
          tokenId: t.tokenId,
          name: t.name ?? t.tokenId.slice(0, 8),
          amount: t.amount.toString(),
          decimals: t.decimals ?? 0,
        });
      }
    }
    return tokens;
  } catch {
    return [];
  }
}
