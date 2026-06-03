import { compile } from "@fleet-sdk/compiler";
import { ErgoAddress } from "@fleet-sdk/core";

const MAINNET = 0;
const TESTNET = 16;

const ESCROW_SCRIPT =
  `sigmaProp(SELF.R4[SigmaProp].get && ` +
  `OUTPUTS(0).propositionBytes == SELF.R4[SigmaProp].get.propBytes && ` +
  `OUTPUTS(0).value >= SELF.value - ((SELF.value * 370) / 10000) && ` +
  `OUTPUTS(1).propositionBytes == SELF.R5[SigmaProp].get.propBytes && ` +
  `OUTPUTS(1).value >= (SELF.value * 370) / 10000 && ` +
  `OUTPUTS(2).value >= 1100000` +
  `) || sigmaProp(HEIGHT > SELF.creationInfo._1 + SELF.R6[Int].get)`;

function main() {
  console.log("=== Mahadex Escrow Contract Compilation ===\n");

  try {
    const tree = compile(ESCROW_SCRIPT, { version: 5 });
    const hex = tree.toHex();
    const testnetAddr = ErgoAddress.fromErgoTree(hex, TESTNET);
    const mainnetAddr = ErgoAddress.fromErgoTree(hex, MAINNET);

    console.log("ErgoTree hex (%d bytes):", hex.length / 2);
    console.log(`  ${hex}\n`);
    console.log("Contract addresses:");
    console.log(`  Testnet (P2S):  ${testnetAddr}`);
    console.log(`  Mainnet (P2S):  ${mainnetAddr}\n`);

    console.log("=== config.ts entries ===\n");
    console.log(`escrowContractTestnetTree: "${hex}",`);
    console.log(`escrowContractTestnet:     "${testnetAddr}",`);
    console.log(`escrowContractMainnetTree: "${hex}",`);
    console.log(`escrowContractMainnet:     "${mainnetAddr}",\n`);

    console.log("=== .env entries ===\n");
    console.log(`VITE_ESCROW_CONTRACT_TESTNET=${testnetAddr}`);
    console.log(`VITE_ESCROW_CONTRACT_MAINNET=${mainnetAddr}`);

    return { hex, testnetAddr: testnetAddr.toString(), mainnetAddr: mainnetAddr.toString() };
  } catch (err) {
    console.error("Compilation failed:", err.message);
    process.exit(1);
  }
}

main();
