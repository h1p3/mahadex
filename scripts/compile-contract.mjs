/**
 * Compile Mahadex Escrow ErgoScript to ErgoTree hex.
 *
 * Usage: node scripts/compile-contract.mjs
 * Output: ErgoTree hex + base58 address for config.ts
 *
 * The compiled contract has no runtime parameters — all parameters
 * are passed via box registers (R4, R5, R6) at creation time.
 */

import { compile } from "@fleet-sdk/compiler";
import { ErgoTree, ErgoAddress, Network } from "@fleet-sdk/core";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const CONTRACT_PATH = resolve(__dirname, "../src/contracts/escrow.es");

/**
 * The escrow contract parameters (set via registers at runtime):
 *   R4[SigmaProp] — seller's public key
 *   R5[SigmaProp] — platform's public key
 *   R6[Int]       — time-lock block count (720 testnet, 1440 mainnet)
 *
 * When building the escrow box, these registers are filled with the
 * actual values. The compiled contract uses them at spend time.
 */
function extractErgoScript(filePath) {
  const content = readFileSync(filePath, "utf-8");
  // Extract the actual ErgoScript between { }
  const match = content.match(/^\s*\{([\s\S]*?)\}\s*$/m);
  if (!match) {
    throw new Error("Could not find ErgoScript block in escrow.es");
  }
  return match[1].trim();
}

function main() {
  console.log("Compiling Mahadex Escrow Contract...\n");

  const source = extractErgoScript(CONTRACT_PATH);

  try {
    const ergoTreeHex = compile(source, { version: 5 });

    const ergoTree = ErgoTree.fromHex(ergoTreeHex);
    const testnetAddr = ErgoAddress.fromErgoTree(ergoTree, Network.TESTNET);
    const mainnetAddr = ErgoAddress.fromErgoTree(ergoTree, Network.MAINNET);

    console.log("=== Compilation Successful ===");
    console.log(`ErgoTree hex (${ergoTreeHex.length / 2} bytes):`);
    console.log(`  ${ergoTreeHex}\n`);
    console.log("Contract addresses:");
    console.log(`  Mainnet:  ${mainnetAddr}`);
    console.log(`  Testnet:  ${testnetAddr}\n`);

    console.log("Add these to config.ts:\n");
    console.log(`  escrowContractAddress: "${testnetAddr}", // testnet`);
    console.log(`  escrowContractAddress: "${mainnetAddr}", // mainnet\n`);

    return { ergoTreeHex, testnetAddr: testnetAddr.toString(), mainnetAddr: mainnetAddr.toString() };
  } catch (err) {
    console.error("Compilation failed:", err.message);
    process.exit(1);
  }
}

main();
