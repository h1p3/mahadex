import type { Sale } from "../types";

export interface DelayedSigningJob {
  saleId: string;
  sellerAddress: string;
  escrowBoxId: string;
  createdAt: number;
  expiresAt: number;
  status: "pending" | "confirmed" | "expired";
}

const inMemoryJobs = new Map<string, DelayedSigningJob>();
let intervals: ReturnType<typeof setInterval>[] = [];
let db: IDBDatabase | null = null;
const DB_NAME = "mahadex-signing";
const STORE = "jobs";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (db) return resolve(db);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "saleId" });
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}

async function persistJob(job: DelayedSigningJob): Promise<void> {
  const d = await openDB();
  const tx = d.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  store.put(job);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadJobs(): Promise<DelayedSigningJob[]> {
  const d = await openDB();
  return new Promise((resolve) => {
    const req = d.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve([]);
  });
}

async function deleteJob(saleId: string): Promise<void> {
  const d = await openDB();
  const tx = d.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  store.delete(saleId);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function createDelayedSigningJob(
  sale: Sale,
  escrowBoxId: string
): Promise<DelayedSigningJob> {
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // 24 hours
  const job: DelayedSigningJob = {
    saleId: sale.id,
    sellerAddress: sale.sellerAddress,
    escrowBoxId,
    createdAt: Date.now(),
    expiresAt,
    status: "pending",
  };

  inMemoryJobs.set(sale.id, job);
  await persistJob(job);
  startExpirationCheck(job);

  return job;
}

function startExpirationCheck(job: DelayedSigningJob): void {
  const interval = setInterval(() => {
    const current = inMemoryJobs.get(job.saleId);
    if (!current || current.status !== "pending") {
      clearInterval(interval);
      return;
    }
    if (Date.now() >= current.expiresAt) {
      current.status = "expired";
      inMemoryJobs.delete(job.saleId);
      deleteJob(job.saleId);
      clearInterval(interval);
      window.dispatchEvent(new CustomEvent("signing-expired", { detail: { saleId: job.saleId } }));
    }
  }, 30_000);
  intervals.push(interval);
}

export async function confirmSale(saleId: string, walletAddress: string): Promise<boolean> {
  const job = inMemoryJobs.get(saleId);
  if (!job) return false;
  if (job.sellerAddress !== walletAddress) return false;
  if (Date.now() >= job.expiresAt) {
    job.status = "expired";
    inMemoryJobs.delete(saleId);
    await deleteJob(saleId);
    return false;
  }
  job.status = "confirmed";
  inMemoryJobs.delete(saleId);
  await deleteJob(saleId);
  return true;
}

export async function restoreJobs(): Promise<void> {
  const jobs = await loadJobs();
  for (const job of jobs) {
    if (job.status === "pending") {
      // Re-check expiration
      if (Date.now() >= job.expiresAt) {
        job.status = "expired";
        await deleteJob(job.saleId);
      } else {
        inMemoryJobs.set(job.saleId, job);
        startExpirationCheck(job);
      }
    }
  }
}

export function getPendingJobs(): DelayedSigningJob[] {
  return Array.from(inMemoryJobs.values()).filter((j) => j.status === "pending");
}

export function getTimeRemaining(job: DelayedSigningJob): number {
  return Math.max(0, job.expiresAt - Date.now());
}

export function onSigningExpired(callback: (saleId: string) => void): () => void {
  const handler = (e: Event) => callback((e as CustomEvent).detail.saleId);
  window.addEventListener("signing-expired", handler);
  return () => window.removeEventListener("signing-expired", handler);
}

export function stopAllChecks(): void {
  intervals.forEach(clearInterval);
  intervals = [];
}
