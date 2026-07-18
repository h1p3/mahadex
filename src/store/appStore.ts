import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Listing, Sale } from "../types";
import { addSale as apiAddSale, updateSale as apiUpdateSale } from "../services/api";

interface AppStore {
  listings: Listing[];
  sales: Sale[];
  addListing: (listing: Listing) => void;
  removeListing: (id: string) => void;
  updateListing: (id: string, updates: Partial<Listing>) => void;
  addSale: (sale: Sale) => void;
  updateSale: (id: string, updates: Partial<Sale>) => void;
  loadListings: (listings: Listing[]) => void;
  loadSales: (sales: Sale[]) => void;
}

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      listings: [],
      sales: [],

      addListing: (listing) =>
        set((state) => ({ listings: [listing, ...state.listings] })),

      removeListing: (id) =>
        set((state) => ({
          listings: state.listings.filter((l) => l.id !== id),
        })),

      updateListing: (id, updates) =>
        set((state) => ({
          listings: state.listings.map((l) =>
            l.id === id ? { ...l, ...updates } : l
          ),
        })),

      addSale: (sale) => {
        apiAddSale(sale);
        set((state) => ({ sales: [sale, ...state.sales] }));
      },

      updateSale: (id, updates) => {
        apiUpdateSale(id, updates);
        set((state) => ({
          sales: state.sales.map((s) =>
            s.id === id ? { ...s, ...updates } : s
          ),
        }));
      },

      loadListings: (listings) => set({ listings }),
      loadSales: (sales) => set({ sales }),
    }),
    {
      name: "mahadex-data",
    }
  )
);
