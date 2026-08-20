import { getVisitorFingerprint } from "../utils/fingerprint";

const API = "/api/ads";

export interface PromotedListing {
  id: string;
  listingId: string;
  sellerAddress: string;
  budget: number;
  costPerView: number;
  totalViews: number;
  totalSpent: number;
  status: string;
  promotedAt: number;
  expiresAt?: number;
  listing: {
    id: string;
    title: string;
    description: string;
    price: string;
    priceUsd?: string;
    sellerAddress: string;
    imageUrl?: string;
    assetClass?: string;
    jurisdiction?: string;
    acceptedMediators: string[];
    createdAt: number;
  };
}

export interface DashboardPromotion {
  id: string;
  listingId: string;
  title: string;
  imageUrl?: string;
  price: string;
  assetClass?: string;
  budget: number;
  costPerView: number;
  totalViews: number;
  totalSpent: number;
  status: string;
  promotedAt: number;
  expiresAt?: number;
  uniqueViews: number;
  recentViews: number;
}

export interface DashboardStats {
  totalPromotions: number;
  totalViews: number;
  totalSpent: number;
}

export interface ListingStats {
  totalUniqueViews: number;
  viewsByDay: { day: number; views: number }[];
  topCategories: { category: string; views: number }[];
}

export interface InterestsStats {
  topCategories: { category: string; total_views: number; total_clicks: number; unique_users: number }[];
  topUsers: { viewer_fingerprint: string; viewer_address: string; categories_explored: number; total_views: number; total_clicks: number }[];
  totalViews: { unique_viewers: number; total_views: number };
  viewDistribution: { category: string; views: number }[];
}

export interface AdWallet {
  balance: number;
  totalEarned: number;
  totalSpent: number;
}

function authHeaders(token: string) {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

export async function trackView(listingId: string, category?: string): Promise<void> {
  try {
    await fetch(`${API}/views`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId,
        fingerprint: getVisitorFingerprint(),
        category: category || null,
      }),
    });
  } catch { /* best effort */ }
}

export async function trackClick(listingId: string, category?: string): Promise<void> {
  try {
    await fetch(`${API}/clicks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId,
        fingerprint: getVisitorFingerprint(),
        category: category || null,
      }),
    });
  } catch { /* best effort */ }
}

export async function getWallet(token: string): Promise<AdWallet> {
  const res = await fetch(`${API}/wallet`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load wallet");
  return res.json();
}

export async function promoteListing(
  token: string,
  listingId: string,
  budget: number,
  costPerView: number,
  expiresInDays?: number
): Promise<{ id: string; expiresAt?: number; balance: number }> {
  const res = await fetch(`${API}/promote`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ listingId, budget, costPerView, expiresInDays }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.error || "Failed to promote listing");
  }
  return data;
}

export async function updatePromotion(
  token: string,
  promotionId: string,
  updates: { status?: string; budget?: number; costPerView?: number }
): Promise<void> {
  const res = await fetch(`${API}/promote/${promotionId}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to update promotion");
  }
}

export async function cancelPromotion(token: string, promotionId: string): Promise<void> {
  const res = await fetch(`${API}/promote/${promotionId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to cancel promotion");
  }
}

export async function getDashboard(token: string): Promise<{ promotions: DashboardPromotion[]; stats: DashboardStats }> {
  const res = await fetch(`${API}/dashboard`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load dashboard");
  return res.json();
}

export async function getListingStats(token: string, listingId: string): Promise<ListingStats> {
  const res = await fetch(`${API}/stats/${listingId}`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load stats");
  return res.json();
}

export async function getInterestsStats(token: string): Promise<InterestsStats> {
  const res = await fetch(`${API}/interests/stats`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error("Failed to load interests stats");
  return res.json();
}

export async function startMockViews(token: string, listingId: string, count: number): Promise<{ inserted: number }> {
  const res = await fetch(`${API}/mock-views`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ listingId, count }),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || "Failed to create mock views");
  }
  return res.json();
}
