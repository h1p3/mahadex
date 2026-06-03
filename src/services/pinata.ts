const PINATA_API_URL = "https://api.pinata.cloud";

function getApiKey(): string | null {
  return import.meta.env.VITE_PINATA_API_KEY || null;
}

function getSecretKey(): string | null {
  return import.meta.env.VITE_PINATA_SECRET_KEY || null;
}

export function isPinataConfigured(): boolean {
  return !!(getApiKey() && getSecretKey());
}

export async function uploadImageToIPFS(
  file: File
): Promise<{ cid: string; url: string }> {
  const apiKey = getApiKey();
  const secretKey = getSecretKey();

  if (!apiKey || !secretKey) {
    throw new Error("Pinata API keys not configured");
  }

  // Validate file type and size
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (!allowed.includes(file.type)) {
    throw new Error(`Unsupported file type: ${file.type}. Use JPEG, PNG, WEBP, or GIF.`);
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("File too large. Maximum size is 10MB.");
  }

  const formData = new FormData();
  formData.append("file", file, file.name);

  const response = await fetch(`${PINATA_API_URL}/pinning/pinFileToIPFS`, {
    method: "POST",
    headers: {
      pinata_api_key: apiKey,
      pinata_secret_api_key: secretKey,
    },
    body: formData,
  });

  if (!response.ok) {
    const err = await response.text().catch(() => "Unknown error");
    throw new Error(`Pinata upload failed: ${err}`);
  }

  const data = await response.json();
  const cid = data.IpfsHash as string;

  return {
    cid,
    url: `https://gateway.pinata.cloud/ipfs/${cid}`,
  };
}

export async function pinJSONToIPFS(
  data: Record<string, unknown>
): Promise<string> {
  const apiKey = getApiKey();
  const secretKey = getSecretKey();

  if (!apiKey || !secretKey) {
    throw new Error("Pinata API keys not configured");
  }

  const response = await fetch(`${PINATA_API_URL}/pinning/pinJSONToIPFS`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      pinata_api_key: apiKey,
      pinata_secret_api_key: secretKey,
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) throw new Error("Pinata JSON pin failed");

  const result = await response.json();
  return result.IpfsHash as string;
}
