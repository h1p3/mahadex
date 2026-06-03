import { useWalletStore } from "../store/walletStore";
import { useAppStore } from "../store/appStore";

export function Header() {
  const { connected, address, balance, connect, disconnect, connecting, network, setNetwork } =
    useWalletStore();
  const listings = useAppStore((s) => s.listings);

  return (
    <header className="sticky top-0 z-50 border-b border-gray-800 bg-gray-950/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
        <a href="/" className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 font-bold text-gray-950">
            M
          </div>
          <span className="text-xl font-bold text-white">Mahadex</span>
        </a>

        <nav className="hidden items-center gap-6 md:flex">
          <a href="/create" className="text-sm text-gray-400 transition hover:text-white">
            Create Listing
          </a>
          <a href="/sales" className="text-sm text-gray-400 transition hover:text-white">
            Sales
          </a>
          <span className="text-sm text-gray-500">
            {listings.length} listings
          </span>
        </nav>

        <div className="flex items-center gap-3">
          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value as "mainnet" | "testnet")}
            className="rounded-lg border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-gray-300"
          >
            <option value="testnet">Testnet</option>
            <option value="mainnet">Mainnet</option>
          </select>

          {connected && balance && (
            <span className="text-xs text-emerald-400">
              {(parseInt(balance) / 1e9).toFixed(4)} ERG
            </span>
          )}

          <button
            onClick={() => (connected ? disconnect() : connect())}
            disabled={connecting}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              connected
                ? "bg-gray-800 text-gray-300 hover:bg-gray-700"
                : "bg-emerald-500 text-white hover:bg-emerald-600"
            } disabled:opacity-50`}
          >
            {connecting
              ? "Connecting..."
              : connected
              ? `${address?.slice(0, 6)}...${address?.slice(-4)}`
              : "Connect Wallet"}
          </button>
        </div>
      </div>
    </header>
  );
}
