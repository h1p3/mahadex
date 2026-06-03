import { compile } from "@fleet-sdk/compiler";
import { ErgoTree, ErgoAddress, Network } from "@fleet-sdk/core";

const contracts = [
  {
    name: "minimal",
    code: `sigmaProp(HEIGHT > SELF.creationHeight + SELF.R6[Int].get)`,
  },
  {
    name: "seller-or-timeout",
    code: `sigmaProp(
  SELF.R4[SigmaProp].get && OUTPUTS(0).value >= SELF.value - ((SELF.value * 370) / 10000)
) || sigmaProp(HEIGHT > SELF.creationHeight + SELF.R6[Int].get)`,
  },
  {
    name: "no-register-timeout",
    code: `sigmaProp(SELF.R4[SigmaProp].get && OUTPUTS(0).value >= SELF.value - ((SELF.value * 370) / 10000))
|| sigmaProp(HEIGHT > SELF.creationHeight + 720)`,
  },
];

for (const { name, code } of contracts) {
  try {
    const tree = compile(code, { version: 5 });
    const hex = tree.toHex();
    const ergoTree = ErgoTree.fromHex(hex);
    const testnet = ErgoAddress.fromErgoTree(ergoTree, Network.TESTNET);
    const mainnet = ErgoAddress.fromErgoTree(ergoTree, Network.MAINNET);
    console.log(`✅ ${name}`);
    console.log(`   Hex: ${hex.substring(0, 64)}...`);
    console.log(`   Testnet: ${testnet}`);
    console.log(`   Mainnet: ${mainnet}`);
  } catch (e) {
    console.log(`❌ ${name}: ${e.message.split("\n")[0]}`);
  }
}
