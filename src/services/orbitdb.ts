import type { Listing } from "../types";

const DB_NAME = "mahadex-listings";

let orbitdbInstance: any = null;
let dbInstance: any = null;
let initPromise: Promise<any> | null = null;

export async function initOrbitDB(): Promise<any> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const { createHelia } = await import("helia");
      // @ts-expect-error - orbit-db types not available
      const { createOrbitDB, Identities } = await import("@orbitdb/core");

      const helia = await createHelia();

      const identity = await Identities.createIdentity({
        id: "mahadex-user",
      });

      orbitdbInstance = await createOrbitDB({ helia, identity });
      dbInstance = await orbitdbInstance.open(DB_NAME, { type: "documents" });

      console.log("OrbitDB initialized, address:", dbInstance.address.toString());
      return dbInstance;
    } catch (err) {
      console.error("OrbitDB init failed:", err);
      initPromise = null;
      return null;
    }
  })();

  return initPromise;
}

export async function addListingToOrbitDB(listing: Listing): Promise<string | null> {
  const db = dbInstance || (await initOrbitDB());
  if (!db) {
    console.warn("OrbitDB not available, listing saved locally only");
    return null;
  }

  try {
    const cid = await db.add(JSON.stringify(listing));
    return cid.toString();
  } catch (err) {
    console.error("Failed to add listing to OrbitDB:", err);
    return null;
  }
}

export async function getListingsFromOrbitDB(): Promise<Listing[]> {
  const db = dbInstance || (await initOrbitDB());
  if (!db) return [];

  try {
    const results: Listing[] = [];
    const iter = db.iterator({ limit: -1 });
    for await (const item of iter) {
      try {
        const listing = JSON.parse(item.value);
        results.push(listing);
      } catch {
        continue;
      }
    }
    return results;
  } catch (err) {
    console.error("Failed to get listings from OrbitDB:", err);
    return [];
  }
}

export function getDBAddress(): string | null {
  return dbInstance?.address?.toString() ?? null;
}

export function isOrbitDBReady(): boolean {
  return dbInstance !== null;
}
