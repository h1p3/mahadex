import { create } from "zustand";
import { persist } from "zustand/middleware";
import { requestChallenge, verifySignature, evmRequestChallenge, signWithEvm, evmVerifySignature } from "../services/auth";

const API_BASE = "/api";

export type AuthChain = "ergo" | "evm";

export interface UserRoles {
  isMediator: boolean;
  isAdmin: boolean;
}

interface AuthState {
  token: string | null;
  address: string | null;
  chain: AuthChain | null;
  roles: UserRoles;
  authenticating: boolean;
  authenticate: (address: string) => Promise<void>;
  authenticateEvm: (address: `0x${string}`, provider: any, chainId: number) => Promise<void>;
  loadRoles: () => Promise<void>;
  clearAuth: () => Promise<void>;
}

const NO_ROLES: UserRoles = { isMediator: false, isAdmin: false };

async function logout(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Server might be offline — ignore
  }
}

function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      address: null,
      chain: null,
      roles: NO_ROLES,
      authenticating: false,

      authenticate: async (address: string) => {
        set({ authenticating: true, address, chain: "ergo" });
        try {
          const { challenge } = await requestChallenge(address);
          if (!challenge) throw new Error("Failed to get challenge");

          let ergo = window.ergo;
          if (!ergo) {
            for (let i = 0; i < 50; i++) {
              await new Promise((r) => setTimeout(r, 100));
              ergo = window.ergo;
              if (ergo) break;
            }
          }
          if (!ergo || !ergo.sign_data) throw new Error("Nautilus wallet not ready");

          const sig = await ergo.sign_data(address, challenge);
          if (!sig) throw new Error("Wallet refused to sign");

          const { token } = await verifySignature(address, sig);
          if (!token) throw new Error("Verification failed");

          set({ token, authenticating: false });
          await get().loadRoles();
        } catch (err) {
          set({ token: null, address: null, chain: null, roles: NO_ROLES, authenticating: false });
          console.error("Auth failed:", err);
          throw err;
        }
      },

      authenticateEvm: async (address: `0x${string}`, provider: any, chainId: number) => {
        set({ authenticating: true, address, chain: "evm" });
        try {
          const { challenge } = await evmRequestChallenge(address);
          if (!challenge) throw new Error("Failed to get EVM challenge");

          const sig = await signWithEvm(provider, address, challenge);

          const { token } = await evmVerifySignature(address, sig, chainId);
          if (!token) throw new Error("EVM verification failed");

          set({ token, authenticating: false });
          await get().loadRoles();
        } catch (err) {
          set({ token: null, address: null, chain: null, roles: NO_ROLES, authenticating: false });
          console.error("EVM Auth failed:", err);
          throw err;
        }
      },

      loadRoles: async () => {
        const { token } = get();
        if (!token) {
          set({ roles: NO_ROLES });
          return;
        }
        try {
          const res = await fetch(`${API_BASE}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) {
            set({ roles: NO_ROLES });
            return;
          }
          const data = await res.json();
          set({ roles: { isMediator: !!data.isMediator, isAdmin: !!data.isAdmin } });
        } catch {
          set({ roles: NO_ROLES });
        }
      },

      clearAuth: async () => {
        const { token } = get();
        await logout(token);
        set({ token: null, address: null, chain: null, roles: NO_ROLES, authenticating: false });
      },
    }),
    {
      name: "mahadex-auth",
      partialize: (state) => ({
        token: state.token,
        address: state.address,
        chain: state.chain,
      }),
      merge: (persisted: unknown, current: AuthState) => {
        const p = persisted as Partial<AuthState> | undefined;
        if (p?.token && p?.address && !isTokenExpired(p.token)) {
          return { ...current, token: p.token, address: p.address, chain: p.chain ?? null, roles: NO_ROLES };
        }
        return current;
      },
      onRehydrateStorage: () => (state) => {
        if (state?.token && isTokenExpired(state.token)) {
          state.clearAuth();
        } else if (state?.token) {
          state.loadRoles();
        }
      },
    }
  )
);
