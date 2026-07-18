import { compile } from "@fleet-sdk/compiler";
import { ErgoAddress } from "@fleet-sdk/core";
import { readFileSync } from "fs";

const MAINNET = 0;
const TESTNET = 16;

function compileContract(name, sourcePath) {
  console.log(`\n=== ${name} ===\n`);
  const code = readFileSync(sourcePath, "utf-8").trim();

  try {
    const tree = compile(code, { version: 5 });
    const hex = tree.toHex();
    const testnetAddr = ErgoAddress.fromErgoTree(hex, TESTNET);
    const mainnetAddr = ErgoAddress.fromErgoTree(hex, MAINNET);

    console.log("ErgoTree hex (%d bytes):", hex.length / 2);
    console.log(`  ${hex}\n`);
    console.log("Addresses:");
    console.log(`  Testnet: ${testnetAddr}`);
    console.log(`  Mainnet: ${mainnetAddr}\n`);

    return { name, hex, testnetAddr: testnetAddr.toString(), mainnetAddr: mainnetAddr.toString() };
  } catch (err) {
    console.error(`  Compilation failed: ${err.message}`);
    return null;
  }
}

function main() {
  const results = [
    compileContract("Escrow Contract v3", "src/contracts/escrow_v3.es"),
    compileContract("Reserve Contract v1", "src/contracts/reserve_v1.es"),
  ].filter(Boolean);

  console.log("\n=== config.ts entries ===\n");
  for (const r of results) {
    console.log(`// ${r.name}`);
    console.log(`// Tree:   "${r.hex}"`);
    console.log(`// Testnet: "${r.testnetAddr}"`);
    console.log(`// Mainnet: "${r.mainnetAddr}"\n`);
  }
}

main();
