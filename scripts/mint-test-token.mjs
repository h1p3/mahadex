import { TransactionBuilder, OutputBuilder, ErgoAddress, BoxSelector, Network } from "@fleet-sdk/core";
import { ErgoHDKey, Prover } from "@fleet-sdk/wallet";
import { readFileSync, existsSync } from "fs";

// Load .env.local automatically (if present)
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

const TESTNET = 16;
const EXPLORER = "https://api-testnet.ergoplatform.com/api/v1";
const MIN_FEE = 1100000n;
const MIN_BOX_VALUE = 1000000n;

function log(label, val) {
  console.log(`  ${label}: ${val}`);
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  return res.json();
}

async function getHeight() {
  const info = await fetchJson(`${EXPLORER}/info`);
  return info.fullHeight ?? info.height;
}

async function getUtxos(address) {
  const limit = 100;
  let offset = 0;
  let all = [];
  for (;;) {
    let page;
    try {
      page = await fetchJson(`${EXPLORER}/boxes/unspent/byAddress/${address}?limit=${limit}&offset=${offset}`);
    } catch (e) {
      if (e.message?.includes("500")) {
        console.error("\n  ⚠ Address has no UTXOs on testnet.");
        console.error("  Get free testnet ERG first:");
        console.error("    https://testnet.ergoplatform.org/faucet\n");
      }
      throw e;
    }
    all = all.concat(page.items);
    if (all.length >= page.total) break;
    offset += limit;
  }
  return all.map(normalizeBox);
}

function normalizeBox(raw) {
  const tokens = (raw.assets ?? []).map(t => ({
    tokenId: t.tokenId,
    amount: BigInt(t.amount),
  }));
  return {
    boxId: raw.boxId,
    value: BigInt(raw.value),
    ergoTree: raw.ergoTree,
    creationHeight: raw.creationHeight,
    assets: tokens,
    additionalRegisters: raw.additionalRegisters ?? {},
    transactionId: raw.transactionId,
    index: raw.index,
  };
}

async function submitTx(signedTx) {
  const res = await fetch(`${EXPLORER}/mempool/transactions/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(signedTx),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Submit failed (${res.status}): ${text}`);
  }
  return res.json();
}

async function main() {
  const mnemonic = process.env.MNEMONIC;
  if (!mnemonic) {
    console.error("Usage: MNEMONIC=\"word1 word2 ...\" node scripts/mint-test-token.mjs");
    console.error("Optional env: TOKEN_NAME (default: TUSE), TOKEN_AMOUNT (default: 1000000), TOKEN_DECIMALS (default: 3)");
    process.exit(1);
  }

  const tokenName = process.env.TOKEN_NAME || "TUSE";
  const tokenAmount = process.env.TOKEN_AMOUNT || "1000000";
  const tokenDecimals = parseInt(process.env.TOKEN_DECIMALS || "3", 10);

  console.log("\n=== Minting Test Token on Ergo Testnet ===\n");
  log("Token name", tokenName);
  log("Amount", tokenAmount);
  log("Decimals", tokenDecimals);

  const key = ErgoHDKey.fromMnemonicSync(mnemonic, { path: "m/44'/429'/0'/0/0" });
  const address = ErgoAddress.fromErgoTree(key.address.ergoTree, Network.Testnet);
  log("Address", address.toString());

  const height = await getHeight();
  log("Block height", height);

  const utxos = await getUtxos(address.toString());
  if (utxos.length === 0) {
    console.error("\nERROR: No UTXOs found. Get testnet ERG from https://testnet.ergoplatform.org/faucet");
    process.exit(1);
  }
  log("UTXOs found", utxos.length);

  const totalErg = utxos.reduce((s, b) => s + b.value, 0n);
  log("Total ERG", `${(Number(totalErg) / 1e9).toFixed(4)}`);

  const selector = new BoxSelector(utxos);
  const inputs = selector.select({ nanoErgs: MIN_FEE + MIN_BOX_VALUE });

  const outputBuilder = new OutputBuilder(MIN_BOX_VALUE, address.toString(), height)
    .mintToken({
      amount: BigInt(tokenAmount),
      name: tokenName,
      decimals: tokenDecimals,
      description: `Test token for Mahadex marketplace (${tokenName})`,
    });

  const unsignedTx = new TransactionBuilder(height)
    .from(inputs)
    .to(outputBuilder)
    .sendChangeTo(address.toString())
    .payMinFee()
    .build();

  const prover = new Prover();
  const signedTx = prover.signTransaction(unsignedTx, [key]);

  log("Transaction built and signed");
  log("Tx ID", signedTx.id);

  const tokenId = signedTx.outputs[0].assets.find(a => a.name === tokenName)?.tokenId
    || signedTx.outputs[0].assets[0]?.tokenId;

  console.log("\n=== RESULT ===\n");
  log("Transaction ID", signedTx.id);
  log("Token ID", tokenId);
  log("Token Name", tokenName);
  log("Explorer URL", `https://testnet.ergoplatform.org/en/transactions/${signedTx.id}`);

  console.log("\nSubmitting to mempool...");
  const result = await submitTx(signedTx);
  log("Submission result", JSON.stringify(result));

  console.log("\n=== DONE ===");
  console.log(`\nAdd to .env.local:\n  USE_TOKEN_ID=${tokenId}\n`);
}
main().catch(e => { console.error("\nFATAL:", e.message); process.exit(1); });
