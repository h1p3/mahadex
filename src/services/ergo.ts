import { getConfig, computeFee, splitFee, NANO_ERG, MINER_FEE_NANO } from "../config";
import type { NetworkType, EscrowState } from "../types";

// ── Helper: wallet ──────────────────────────────────────

function getWallet() {
  const ergo = window.ergo;
  if (!ergo) throw new Error("Nautilus wallet not found");
  return ergo;
}

function getHeight(ergo: NonNullable<Window["ergo"]>) {
  return ergo.get_current_height();
}

function getUtxos(ergo: NonNullable<Window["ergo"]>) {
  return ergo.get_utxos();
}

function selectUtxos(utxos: NonNullable<Awaited<ReturnType<NonNullable<Window["ergo"]>["get_utxos"]>>>, target: number, maxInputs = 20) {
  const sorted = [...utxos].sort((a, b) => parseInt(b.value) - parseInt(a.value));
  const selected: typeof utxos = [];
  let sum = 0;
  for (const u of sorted) {
    if (sum >= target && selected.length > 0) break;
    selected.push(u);
    sum += parseInt(u.value);
    if (selected.length >= maxInputs) break;
  }
  return { selected, sum, change: sum - target };
}

// ── Helper: register encoding ────────────────────────────

function encodeSigmaProp(pkBytes: Uint8Array): string {
  const parts = [0x07, 0x01, 0xcd, ...pkBytes];
  return Array.from(parts).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function encodeInt(value: number): string {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigInt64(0, BigInt(Math.floor(value)), false);
  return "04" + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function encodeLong(value: bigint): string {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigInt64(0, value, false);
  return "04" + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function extractPkBytes(ergoTree: string): Uint8Array {
  const cdIdx = ergoTree.indexOf("cd");
  if (cdIdx === -1) throw new Error("Cannot extract public key from ergoTree");
  const pkHex = ergoTree.slice(cdIdx + 2, cdIdx + 68);
  const bytes = new Uint8Array(33);
  for (let i = 0; i < 33; i++) bytes[i] = parseInt(pkHex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

async function addressToErgoTree(address: string): Promise<string> {
  // P2PK address → ErgoTree hex or base58
  return address;
}

// ── Fee math ────────────────────────────────────────────

export function calculateFee(priceERG: number, feeBp: number): { platformFee: number; sellerPayout: number; mediatorFee: number; feeTotal: number } {
  const feeTotal = (priceERG * feeBp) / 10000;
  return {
    feeTotal,
    platformFee: 0,
    sellerPayout: priceERG,
    mediatorFee: 0,
  };
}

// ── Reserve box creation (seller) ────────────────────────

export async function createReserveBox(
  sellerAddress: string,
  plannedSalesVolumeERG: string,
  network: NetworkType
): Promise<{ boxId: string; txId: string }> {
  const ergo = getWallet();
  const config = getConfig(network);
  const reserveAmount = Math.floor((parseFloat(plannedSalesVolumeERG) * config.sellerReservePercent) / 100 * NANO_ERG);
  const height = await getHeight(ergo);
  const utxos = await getUtxos(ergo);

  if (!utxos?.length) throw new Error("No UTXOs available");

  const { selected, sum, change } = selectUtxos(utxos, reserveAmount + MINER_FEE_NANO);
  if (sum < reserveAmount + MINER_FEE_NANO) throw new Error("Insufficient funds for reserve");

  const sellerTree = await addressToErgoTree(sellerAddress);
  const platformTree = await addressToErgoTree(config.platformWallet);

  const outputs: Array<Record<string, unknown>> = [
    {
      value: reserveAmount.toString(),
      ergoTree: config.reserveContractAddress,
      assets: [],
      additionalRegisters: {
        R4: encodeSigmaProp(extractPkBytes(sellerTree)),   // seller
        R5: encodeSigmaProp(extractPkBytes(platformTree)),  // platform
        R6: encodeSigmaProp(new Uint8Array(33)),             // mediator (placeholder, updated on dispute)
      },
      creationHeight: height,
    },
  ];

  if (change > MINER_FEE_NANO) {
    outputs.push({
      value: change.toString(),
      ergoTree: sellerAddress,
      assets: [],
      additionalRegisters: {},
      creationHeight: height,
    });
  }

  const tx = {
    inputs: selected.map((u) => ({ boxId: u.boxId })),
    dataInputs: [],
    outputs,
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  const txId = await ergo.submit_tx(signed as string);
  return { txId, boxId: txId };
}

// ── Escrow creation (buyer) ──────────────────────────────

export async function createEscrowTransaction(
  buyerAddress: string,
  sellerAddress: string,
  mediatorAddress: string,
  priceERG: string,
  network: NetworkType,
  reserveBoxId: string
): Promise<{ txId: string; boxId: string }> {
  const ergo = getWallet();
  const config = getConfig(network);
  const priceNano = Math.floor(parseFloat(priceERG) * NANO_ERG);
  const height = await getHeight(ergo);
  const utxos = await getUtxos(ergo);
  if (!utxos?.length) throw new Error("No UTXOs available");

  const totalNeeded = priceNano + MINER_FEE_NANO;
  const { selected, sum, change } = selectUtxos(utxos, totalNeeded);
  if (sum < totalNeeded) throw new Error(`Need ${(totalNeeded / NANO_ERG).toFixed(4)} ERG, have ${(sum / NANO_ERG).toFixed(4)}`);

  const sellerTree = await addressToErgoTree(sellerAddress);
  const buyerTree = await addressToErgoTree(buyerAddress);
  const mediatorTree = await addressToErgoTree(mediatorAddress);

  const outputs: Array<Record<string, unknown>> = [
    {
      value: priceNano.toString(),
      ergoTree: config.escrowContractAddress,
      assets: [],
      additionalRegisters: {
        R4: encodeSigmaProp(extractPkBytes(sellerTree)),   // seller_pk
        R5: encodeSigmaProp(extractPkBytes(buyerTree)),     // buyer_pk
        R6: encodeSigmaProp(extractPkBytes(mediatorTree)),  // mediator_pk
        R7: encodeInt(0),                                    // state = Active
        R8: encodeInt(height + config.claimByBlocks),        // deadline = claim_by
        R9: encodeInt(config.inspectionWindowBlocks),        // inspection_window
      },
      creationHeight: height,
    },
  ];

  if (change > MINER_FEE_NANO) {
    outputs.push({
      value: change.toString(),
      ergoTree: buyerAddress,
      assets: [],
      additionalRegisters: {},
      creationHeight: height,
    });
  }

  const tx = {
    inputs: selected.map((u) => ({ boxId: u.boxId })),
    dataInputs: reserveBoxId ? [{ boxId: reserveBoxId }] : [],
    outputs,
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  const txId = await ergo.submit_tx(signed as string);
  return { txId, boxId: txId };
}

// ── Seller claims shipment (Active → Claimed) ───────────

export async function claimShipment(
  escrowBoxId: string,
  network: NetworkType,
  buyerAddress: string
): Promise<string> {
  const ergo = getWallet();
  const config = getConfig(network);
  const height = await getHeight(ergo);

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      {
        value: "0", // filled from input box value
        ergoTree: config.escrowContractAddress,
        assets: [],
        additionalRegisters: {
          R7: encodeInt(1),                              // state = Claimed
          R8: encodeInt(height + config.inspectionWindowBlocks), // deadline = inspection
          R9: encodeInt(config.inspectionWindowBlocks),
        },
      },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}

// ── Buyer confirms receipt (Claimed → Success) ──────────

export async function confirmReceipt(
  escrowBoxId: string,
  sellerAddress: string,
  priceERG: string
): Promise<string> {
  const ergo = getWallet();
  const priceNano = Math.floor(parseFloat(priceERG) * NANO_ERG);

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      {
        value: (priceNano - MINER_FEE_NANO).toString(),
        ergoTree: sellerAddress,
        assets: [],
        additionalRegisters: {},
      },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}

// ── Seller refunds (Active/Claimed → Refund) ────────────

export async function refundEscrow(
  escrowBoxId: string,
  buyerAddress: string,
  priceERG: string
): Promise<string> {
  const ergo = getWallet();
  const priceNano = Math.floor(parseFloat(priceERG) * NANO_ERG);

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      {
        value: (priceNano - MINER_FEE_NANO).toString(),
        ergoTree: buyerAddress,
        assets: [],
        additionalRegisters: {},
      },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}

// ── Timed refund (Active, claim_by passed) ───────────────

export async function timedRefund(
  escrowBoxId: string,
  buyerAddress: string,
  priceERG: string
): Promise<string> {
  return refundEscrow(escrowBoxId, buyerAddress, priceERG);
}

// ── Timed release (Claimed, inspection passed) ──────────

export async function timedRelease(
  escrowBoxId: string,
  sellerAddress: string,
  priceERG: string
): Promise<string> {
  return confirmReceipt(escrowBoxId, sellerAddress, priceERG);
}

// ── Open dispute (Active/Claimed → Disputed) ────────────

export async function openDispute(
  escrowBoxId: string,
  network: NetworkType
): Promise<string> {
  const ergo = getWallet();
  const config = getConfig(network);
  const height = await getHeight(ergo);

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      {
        value: "0",
        ergoTree: config.escrowContractAddress,
        assets: [],
        additionalRegisters: {
          R7: encodeInt(2),                                        // state = Disputed
          R8: encodeInt(height + config.mediationWindowBlocks),     // deadline = mediation deadline
        },
      },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}

// ── Resolve dispute (mediator rules) ─────────────────────

export async function resolveDispute(
  escrowBoxId: string,
  sellerAddress: string,
  buyerAddress: string,
  sellerShareNano: number,
  buyerShareNano: number
): Promise<string> {
  const ergo = getWallet();

  const tx = {
    inputs: [{ boxId: escrowBoxId }],
    dataInputs: [],
    outputs: [
      {
        value: sellerShareNano.toString(),
        ergoTree: sellerAddress,
        assets: [],
        additionalRegisters: {},
      },
      {
        value: buyerShareNano.toString(),
        ergoTree: buyerAddress,
        assets: [],
        additionalRegisters: {},
      },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}

// ── Deduct fee from reserve (platform) ──────────────────

export async function deductReserveFee(
  reserveBoxId: string,
  priceERG: string,
  network: NetworkType
): Promise<string> {
  const ergo = getWallet();
  const config = getConfig(network);
  const priceNano = BigInt(Math.floor(parseFloat(priceERG) * NANO_ERG));
  const feeTotal = computeFee(priceNano, config.feeBp);
  const { mediator: mediatorFee, platform: platformFee } = splitFee(feeTotal, config.mediatorFeeBp);

  const tx = {
    inputs: [{ boxId: reserveBoxId }],
    dataInputs: [],
    outputs: [
      {
        value: mediatorFee.toString(),
        ergoTree: config.platformWallet, // placeholder: route to mediator
        assets: [],
        additionalRegisters: {},
      },
      {
        value: platformFee.toString(),
        ergoTree: config.platformWallet,
        assets: [],
        additionalRegisters: {},
      },
    ],
    fee: MINER_FEE_NANO.toString(),
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}

// ── NFT minting (buyer receipt) ─────────────────────────

export async function mintNFTToBuyer(
  buyerAddress: string,
  listingId: string,
  title: string,
  description: string,
  saleId: string
): Promise<string> {
  const ergo = getWallet();
  const utxos = await getUtxos(ergo);
  const height = await getHeight(ergo);
  if (!utxos?.length) throw new Error("No UTXOs for NFT minting");

  const metadata = {
    name: `Mahadex Receipt #${saleId.slice(0, 8)}`,
    description: `Purchase receipt: ${description.slice(0, 100)}`,
    image: "",
    collection: { name: "Mahadex Receipts" },
    properties: { listingId, saleId, timestamp: Date.now(), title },
  };

  const metaHex = Array.from(new TextEncoder().encode(JSON.stringify(metadata)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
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
        ergoTree: (await ergo.get_used_addresses())[0],
        assets: utxos[0].assets || [],
        additionalRegisters: {},
      },
    ],
    fee: "1000000",
  };

  const signed = await ergo.sign_tx(tx);
  return typeof signed === "string" ? signed : await ergo.submit_tx(signed);
}
