import { getConfig, NANO_ERG, MINER_FEE_NANO } from "../config";
import type { NetworkType } from "../types";

// ── Fee math ────────────────────────────────────────────

export function calculateFee(priceERG: number) {
  const platformFee = (priceERG * 370) / 10000;
  const sellerPayout = priceERG - platformFee;
  return { sellerPayout, platformFee, minerFee: MINER_FEE_NANO / NANO_ERG };
}

// ── Register encoding ───────────────────────────────────

function encodeSigmaPropReg(pkBytes: Uint8Array): string {
  // SigmaProp(ProveDlog(pk)) = 07 + 01 + cd + 33-byte pk
  const parts = [0x07, 0x01, 0xcd, ...pkBytes];
  return Array.from(parts)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function encodeIntReg(value: number): string {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigInt64(0, BigInt(Math.floor(value)), false);
  return "04" + Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Extract 33-byte compressed public key from a P2PK ErgoTree hex.
 * P2PK tree format: 0008cd<33bytes> or 08cd<33bytes>
 */
function extractPkBytes(ergoTree: string): Uint8Array {
  // Find 'cd' marker and take the next 33 bytes
  const cdIdx = ergoTree.indexOf("cd");
  if (cdIdx === -1) throw new Error("Cannot extract public key from ergoTree");
  const pkHex = ergoTree.slice(cdIdx + 2, cdIdx + 68); // 66 hex chars = 33 bytes
  const bytes = new Uint8Array(33);
  for (let i = 0; i < 33; i++) {
    bytes[i] = parseInt(pkHex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Fetch the ErgoTree hex for a base58 address from the node API.
 * Falls back to using the address directly if fetch fails.
 */
async function addressToErgoTreeHex(address: string, network: NetworkType): Promise<string> {
  try {
    const { getApiUrl } = await import("../config");
    const url = `${getApiUrl(network)}/api/v1/addresses/${address}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    return data.ergoTree || address;
  } catch {
    // Explorer address lookup is more reliable for P2PK
    try {
      const { getApiUrl } = await import("../config");
      const url = `${getApiUrl(network)}/api/v1/addresses/${address}/balance`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      return data.ergoTree || address;
    } catch {
      return address;
    }
  }
}

// ── Escrow creation (buyer) ─────────────────────────────

export async function createEscrowTransaction(
  buyerAddress: string,
  sellerAddress: string,
  priceERG: string,
  network: NetworkType
): Promise<{ txId: string; boxId: string }> {
  const ergo = window.ergo;
  if (!ergo) throw new Error("Nautilus wallet not found");

  const config = getConfig(network);
  const priceNano = Math.floor(parseFloat(priceERG) * NANO_ERG);
  const utxos = await ergo.get_utxos();
  const currentHeight = await ergo.get_current_height();

  if (!utxos?.length) {
    throw new Error("No UTXOs available. Fund your wallet first.");
  }

  const totalInput = utxos.reduce((s, u) => s + parseInt(u.value), 0);
  const totalNeeded = priceNano + MINER_FEE_NANO;

  if (totalInput < totalNeeded) {
    throw new Error(
      `Need ${(totalNeeded / NANO_ERG).toFixed(4)} ERG, have ${(totalInput / NANO_ERG).toFixed(4)}`
    );
  }

  // Greedy UTXO selection (up to 20 inputs to avoid oversized tx)
  const sorted = [...utxos].sort((a, b) => parseInt(b.value) - parseInt(a.value));
  const selected: typeof utxos = [];
  let sum = 0;
  for (const u of sorted) {
    if (sum >= totalNeeded && selected.length > 0) break;
    selected.push(u);
    sum += parseInt(u.value);
  }
  const change = sum - totalNeeded;

  // Fetch ergoTree for seller and platform to extract their public keys
  const sellerTree = await addressToErgoTreeHex(sellerAddress, network);
  const platformTree = await addressToErgoTreeHex(config.platformWallet, network);

  const registers: Record<string, string> = {
    R4: encodeSigmaPropReg(extractPkBytes(sellerTree)),
    R5: encodeSigmaPropReg(extractPkBytes(platformTree)),
    R6: encodeIntReg(config.signingWindowBlocks),
  };

  const outputs = [
    {
      value: priceNano.toString(),
      ergoTree: config.escrowContractAddress,
      assets: [] as Array<{ tokenId: string; amount: string }>,
      additionalRegisters: registers,
      creationHeight: currentHeight,
    },
  ];

  if (change > 0) {
    outputs.push({
      value: change.toString(),
      ergoTree: buyerAddress,
      assets: [] as Array<{ tokenId: string; amount: string }>,
      additionalRegisters: {} as Record<string, string>,
      creationHeight: currentHeight,
    });
  }

  const tx = { inputs: selected.map((u) => ({ boxId: u.boxId })), dataInputs: [], outputs, fee: MINER_FEE_NANO.toString() };

  const signedTx = await ergo.sign_tx(tx);
  const txId = await ergo.submit_tx(signedTx as string);
  return { txId, boxId: txId };
}

// ── Sale confirmation (seller) ──────────────────────────

export async function confirmAndReleaseEscrow(
  escrowBoxId: string,
  sellerAddress: string,
  priceERG: string,
  network: NetworkType
): Promise<string> {
  const ergo = window.ergo;
  if (!ergo) throw new Error("Nautilus wallet not found");
  const config = getConfig(network);
  const { sellerPayout, platformFee } = calculateFee(parseFloat(priceERG));

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      { value: Math.floor(sellerPayout * NANO_ERG).toString(), ergoTree: sellerAddress, assets: [], additionalRegisters: {} },
      { value: Math.floor(platformFee * NANO_ERG).toString(), ergoTree: config.platformWallet, assets: [], additionalRegisters: {} },
      { value: MINER_FEE_NANO.toString(), ergoTree: "1005040004000e36100204a00b08cd0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798483ada7726a3c4655da4fbfc0e1108a8fd17b448a690401040a05010f4ee690c09a970e1eb57c7f9a5b1f5d6e4056380e3240204060e2e050b08cd021a8aea027c8f22012057d7cf8f380e12cd0299c0290f26ed6e0c8c0f28312b9be1e0f000a08cd031a8aea027c8f22012057d7cf8f380e12cd0299c0290f26ed6e0c8c0f28312b9be1e0f00", assets: [], additionalRegisters: {} },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signedTx = await ergo.sign_tx(tx);
  return typeof signedTx === "string" ? signedTx : await ergo.submit_tx(signedTx);
}

// ── Timeout reclaim (buyer) ─────────────────────────────

export async function reclaimExpiredEscrow(
  escrowBoxId: string,
  buyerAddress: string,
  priceERG: string
): Promise<string> {
  const ergo = window.ergo;
  if (!ergo) throw new Error("Nautilus wallet not found");
  const priceNano = Math.floor(parseFloat(priceERG) * NANO_ERG);

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      { value: (priceNano - MINER_FEE_NANO).toString(), ergoTree: buyerAddress, assets: [], additionalRegisters: {} },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signedTx = await ergo.sign_tx(tx);
  return typeof signedTx === "string" ? signedTx : await ergo.submit_tx(signedTx);
}

// ── NFT minting (seller after confirmation) ─────────────

export async function mintNFTToBuyer(
  buyerAddress: string,
  listingId: string,
  title: string,
  description: string
): Promise<string> {
  const ergo = window.ergo;
  if (!ergo) throw new Error("Nautilus wallet not found");

  const addresses = await ergo.get_used_addresses();
  const utxos = await ergo.get_utxos();
  const height = await ergo.get_current_height();

  if (!utxos?.length) throw new Error("No UTXOs for NFT minting");

  const metadata = {
    name: `Mahadex Receipt #${listingId.slice(0, 8)}`,
    description: `Purchase receipt: ${description.slice(0, 100)}`,
    image: "",
    collection: { name: "Mahadex Receipts" },
    properties: { listingId, timestamp: Date.now(), title },
  };

  const metaHex = Array.from(new TextEncoder().encode(JSON.stringify(metadata)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const metaLenHex = metaHex.length.toString(16);

  const tx = {
    inputs: [{ boxId: utxos[0].boxId }],
    dataInputs: [],
    outputs: [
      {
        value: "1000000",
        ergoTree: buyerAddress,
        assets: [{ tokenId: utxos[0].boxId, amount: "1" }],
        additionalRegisters: { R4: `0e${metaLenHex}${metaHex}` },
        creationHeight: height,
      },
      {
        value: (parseInt(utxos[0].value) - 2000000).toString(),
        ergoTree: addresses[0],
        assets: utxos[0].assets || [],
        additionalRegisters: {},
      },
    ],
    fee: "1000000",
  };

  const signedTx = await ergo.sign_tx(tx);
  return typeof signedTx === "string" ? signedTx : await ergo.submit_tx(signedTx);
}
