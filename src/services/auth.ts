const API_BASE = "/api";

export async function requestChallenge(address: string): Promise<{ challenge: string }> {
  const res = await fetch(`${API_BASE}/auth/challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address }),
  });
  if (!res.ok) throw new Error("Challenge request failed");
  return res.json();
}

export async function verifySignature(
  address: string,
  signature: string
): Promise<{ token: string }> {
  const res = await fetch(`${API_BASE}/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, signature }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Verification failed" }));
    throw new Error(err.error || "Verification failed");
  }
  return res.json();
}

// ── EVM Auth ────────────────────────────────────────────────────────

export async function evmRequestChallenge(address: string): Promise<{ challenge: string }> {
  const res = await fetch(`${API_BASE}/auth/evm-challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address }),
  });
  if (!res.ok) throw new Error("EVM challenge request failed");
  return res.json();
}

export async function signWithEvm(provider: any, address: `0x${string}`, message: string): Promise<string> {
  const sig = await provider.request({
    method: "personal_sign",
    params: [message, address],
  });
  return sig as string;
}

export async function evmVerifySignature(
  address: string,
  signature: string,
  chainId: number
): Promise<{ token: string }> {
  const res = await fetch(`${API_BASE}/auth/evm-verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, signature, chainId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "EVM verification failed" }));
    throw new Error(err.error || "EVM verification failed");
  }
  return res.json();
}
