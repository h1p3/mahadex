import { compile } from "@fleet-sdk/compiler";

const tests = [
  ["sigmaProp get", `sigmaProp(SELF.R4[SigmaProp].get)`],
  ["propBytes", `sigmaProp(SELF.R4[SigmaProp].get.propBytes == OUTPUTS(0).propositionBytes)`],
  ["OUTPUTS propBytes", `sigmaProp(OUTPUTS(0).propositionBytes.size > 0)`],
  ["AND with get", `sigmaProp(SELF.R4[SigmaProp].get && true)`],
];

for (const [name, code] of tests) {
  try {
    const r = compile(code, { version: 5 });
    console.log(`✅ ${name}: ${r.toHex().substring(0, 30)}...`);
  } catch (e) {
    const msg = (e.message || "").split("\n")[0] || "no message";
    console.log(`❌ ${name}: ${msg.substring(0, 120)}`);
  }
}
