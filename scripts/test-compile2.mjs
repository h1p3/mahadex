import { compile } from "@fleet-sdk/compiler";

const tests = [
  ["SELF", `sigmaProp(SELF.value > 0)`],
  ["HEIGHT", `sigmaProp(HEIGHT > 0)`],
  ["R4", `sigmaProp(SELF.R4[SigmaProp].isDefined)`],
  ["R4 get", `sigmaProp(SELF.R4[SigmaProp].get)`],
  ["OUTPUTS", `sigmaProp(OUTPUTS(0).value > 0)`],
  ["OR", `sigmaProp(true) || sigmaProp(false)`],
  ["AND", `sigmaProp(true && false)`],
  ["ARITH", `sigmaProp(1 + 1 == 2)`],
  ["creationHeight", `sigmaProp(SELF.creationHeight + 100 > 0)`],
];

for (const [name, code] of tests) {
  try {
    const r = compile(code, { version: 5 });
    console.log(`✅ ${name}: ${r.toHex().substring(0, 30)}...`);
  } catch (e) {
    console.log(`❌ ${name}: ${(e.message || "no message").split("\n")[0].substring(0, 120)}`);
  }
}
