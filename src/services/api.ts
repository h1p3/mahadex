import { useAuthStore } from "../store/authStore";
import type { Listing, Sale, Message, Review } from "../types";

const API_BASE = "/api";

function authHeaders(): Record<string, string> {
  const token = useAuthStore.getState().token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiJson(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, init);
  if (!res.ok) return null;
  return res.json();
}

// Health
export async function checkHealth(): Promise<boolean> {
  const data = await apiJson(`${API_BASE}/health`, {
    signal: AbortSignal.timeout(5000),
  });
  return data?.status === "ready";
}

// Listings
export async function addListing(listing: Listing): Promise<string | null> {
  const data = await apiJson(`${API_BASE}/listings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(listing),
  });
  return data?.cid || null;
}

export async function getListing(id: string): Promise<Listing | null> {
  return apiJson(`${API_BASE}/listings/${id}`);
}

export async function getListings(): Promise<Listing[]> {
  const data = await apiJson(`${API_BASE}/listings`);
  return Array.isArray(data) ? data : [];
}

// Sales
export async function getSales(): Promise<Sale[]> {
  const data = await apiJson(`${API_BASE}/sales`);
  return Array.isArray(data) ? data : [];
}

export async function addSale(sale: Sale): Promise<string | null> {
  const data = await apiJson(`${API_BASE}/sales`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(sale),
  });
  return data?.id || null;
}

export async function updateSale(id: string, updates: Partial<Sale>): Promise<boolean> {
  const data = await apiJson(`${API_BASE}/sales/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(updates),
  });
  return data?.ok === true;
}

// Messages
export async function getMessages(saleId: string): Promise<Message[]> {
  const data = await apiJson(`${API_BASE}/messages/${saleId}`);
  return Array.isArray(data) ? data : [];
}

export async function addMessage(msg: Message): Promise<string | null> {
  const data = await apiJson(`${API_BASE}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(msg),
  });
  return data?.id || null;
}

// Reviews
export async function getReviews(sellerAddress: string): Promise<Review[]> {
  const data = await apiJson(`${API_BASE}/reviews/${sellerAddress}`);
  return Array.isArray(data) ? data : [];
}

export async function addReview(review: Review): Promise<string | null> {
  const data = await apiJson(`${API_BASE}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(review),
  });
  return data?.id || null;
}
