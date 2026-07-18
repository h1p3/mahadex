import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import translate from "@iamtraction/google-translate";

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOCALES_DIR = resolve(__dirname, "..", "locales");

// [apiCode, fileCode]
const LANGUAGES = [
  ["ru", "ru"],
  ["zh-CN", "zh"],
  ["hi", "hi"],
  ["es", "es"],
  ["ar", "ar"],
  ["fr", "fr"],
  ["pt", "pt"],
  ["de", "de"],
  ["ja", "ja"],
];
const SKIP_KEYS = new Set(["brand"]);

function flatten(obj, prefix = "") {
  const result = {};
  for (const [key, val] of Object.entries(obj)) {
    const k = prefix ? `${prefix}.${key}` : key;
    if (typeof val === "object" && val !== null && !Array.isArray(val)) {
      Object.assign(result, flatten(val, k));
    } else if (typeof val === "string") {
      result[k] = val;
    }
  }
  return result;
}

function unflatten(obj) {
  const result = {};
  for (const [key, val] of Object.entries(obj)) {
    const parts = key.split(".");
    let cur = result;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]]) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = val;
  }
  return result;
}

function isInterpolated(val) {
  return /\{\{.*?\}\}/.test(val);
}

async function translateStrings(strings, targetLang) {
  const entries = Object.entries(strings);
  const batchSize = 50;
  const result = {};

  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    const texts = batch.map(([, val]) => (isInterpolated(val) ? val.replace(/\{\{(\w+)\}\}/g, "___$1___") : val));

    try {
      const res = await translate(texts, { from: "en", to: targetLang });
      const translated = Array.isArray(res) ? res : [res];

      batch.forEach(([key], idx) => {
        let t = translated[idx]?.text ?? batch[idx][1];
        if (isInterpolated(batch[idx][1])) {
          t = t.replace(/___(\w+)___/g, "{{$1}}");
        }
        result[key] = t;
      });
    } catch (err) {
      console.error(`Batch failed (${targetLang}, offset ${i}):`, err.message);
      // fallback: keep English
      batch.forEach(([key, val]) => {
        result[key] = val;
      });
    }

    if (i + batchSize < entries.length) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  return result;
}

async function main() {
  const sourcePath = resolve(LOCALES_DIR, "en.json");
  const source = JSON.parse(readFileSync(sourcePath, "utf-8"));
  const flat = flatten(source);

  // Filter out SKIP_KEYS
  const toTranslate = {};
  for (const [key, val] of Object.entries(flat)) {
    const topKey = key.split(".")[0];
    if (!SKIP_KEYS.has(topKey)) {
      toTranslate[key] = val;
    }
  }

  for (const [apiCode, fileCode] of LANGUAGES) {
    console.log(`Translating to ${apiCode} (-> ${fileCode}.json)...`);
    const translated = await translateStrings(toTranslate, apiCode);

    // Merge translated values into a deep clone of source
    const merged = JSON.parse(JSON.stringify(source));
    for (const [key, val] of Object.entries(translated)) {
      const parts = key.split(".");
      let cur = merged;
      for (let i = 0; i < parts.length - 1; i++) {
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = val;
    }

    const outPath = resolve(LOCALES_DIR, `${fileCode}.json`);
    writeFileSync(outPath, JSON.stringify(merged, null, 2) + "\n");
    console.log(`  -> ${fileCode}.json written`);
  }

  console.log("Done!");
}

main().catch(console.error);
