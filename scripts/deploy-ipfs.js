import { createReadStream, readdirSync } from "fs";
import { join, resolve } from "path";

const PINATA_API_URL = "https://api.pinata.cloud";
const PINATA_API_KEY = process.env.VITE_PINATA_API_KEY;
const PINATA_SECRET_KEY = process.env.VITE_PINATA_SECRET_KEY;

if (!PINATA_API_KEY || !PINATA_SECRET_KEY) {
  console.error("Set VITE_PINATA_API_KEY and VITE_PINATA_SECRET_KEY");
  process.exit(1);
}

const distDir = resolve(import.meta.dirname, "../dist");

async function pinFile(filePath, name) {
  const formData = new FormData();
  formData.append("file", createReadStream(filePath), name);

  const response = await fetch(`${PINATA_API_URL}/pinning/pinFileToIPFS`, {
    method: "POST",
    headers: {
      pinata_api_key: PINATA_API_KEY,
      pinata_secret_api_key: PINATA_SECRET_KEY,
    },
    body: formData,
  });

  const data = await response.json();
  return data.IpfsHash;
}

async function pinDirectory(dirPath) {
  const formData = new FormData();

  const files = readdirSync(dirPath, { withFileTypes: true, recursive: true });
  for (const file of files) {
    if (file.isFile()) {
      const filePath = join(file.parentPath || file.path, file.name);
      formData.append("file", createReadStream(filePath), filePath.replace(distDir, ""));
    }
  }

  const response = await fetch(`${PINATA_API_URL}/pinning/pinFileToIPFS`, {
    method: "POST",
    headers: {
      pinata_api_key: PINATA_API_KEY,
      pinata_secret_api_key: PINATA_SECRET_KEY,
    },
    body: formData,
  });

  const data = await response.json();
  return data.IpfsHash;
}

async function deploy() {
  console.log("Deploying to IPFS via Pinata...");
  console.log("Dist directory:", distDir);

  try {
    const cid = await pinDirectory(distDir);
    console.log(`\nDeployed!`);
    console.log(`IPFS CID: ${cid}`);
    console.log(`Gateway: https://gateway.pinata.cloud/ipfs/${cid}`);
    console.log(`IPFS URI: ipfs://${cid}`);
  } catch (err) {
    console.error("Deploy failed:", err);
    process.exit(1);
  }
}

deploy();
