import pg from "pg";
import { ethers } from "ethers";

const { Pool } = pg;
const POLL_INTERVAL_MS = 30_000;
const REQUIRED_CONFIRMATIONS = 6;
const USDT_BSC_MAINNET = "0x55d398326f99059fF775485246999027B3197955";
const USDC_POLYGON_MAINNET = "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359";

const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST || "localhost",
        port: parseInt(process.env.PGPORT || "6432", 10),
        database: process.env.PGDATABASE || "mahadex",
        user: process.env.PGUSER || "mahadex",
        password: process.env.PGPASSWORD || "",
      }
);

const providers = {};

function getProvider(chain) {
  if (providers[chain]) return providers[chain];
  const url =
    chain === "bsc"
      ? process.env.BSC_RPC || "https://bsc-dataseed1.binance.org"
      : process.env.POLYGON_RPC || "https://polygon-rpc.com";
  providers[chain] = new ethers.JsonRpcProvider(url);
  return providers[chain];
}

function getTokenAddress(chain, token) {
  if (chain === "bsc" && token === "USDT") return USDT_BSC_MAINNET;
  if (chain === "polygon" && token === "USDC") return USDC_POLYGON_MAINNET;
  return null;
}

const ERC20_TRANSFER_ABI = [
  "event Transfer(address indexed from, address indexed to, uint256 value)",
];

async function checkPayment(payment) {
  const { id, chain, token, tx_hash, amount } = payment;
  if (!tx_hash) return;

  try {
    const provider = getProvider(chain);
    const receipt = await provider.getTransactionReceipt(tx_hash);
    if (!receipt) return; // still pending

    if (receipt.confirmations < REQUIRED_CONFIRMATIONS) {
      await pool.query(
        "UPDATE payments SET confirmations = $1 WHERE id = $2",
        [receipt.confirmations, id]
      );
      return;
    }

    // Verify token transfer
    const tokenAddress = getTokenAddress(chain, token);
    if (!tokenAddress) {
      await pool.query(
        "UPDATE payments SET status = 'failed' WHERE id = $1",
        [id]
      );
      return;
    }

    const contract = new ethers.Contract(tokenAddress, ERC20_TRANSFER_ABI, provider);
    const transferLog = receipt.logs.find(
      (log) =>
        log.address.toLowerCase() === tokenAddress.toLowerCase() &&
        log.topics[0] === ethers.id("Transfer(address,address,address)")
    );

    if (!transferLog) {
      await pool.query(
        "UPDATE payments SET status = 'failed' WHERE id = $1",
        [id]
      );
      return;
    }

    const parsed = contract.interface.parseLog({
      topics: transferLog.topics,
      data: transferLog.data,
    });

    if (!parsed) {
      await pool.query(
        "UPDATE payments SET status = 'failed' WHERE id = $1",
        [id]
      );
      return;
    }

    const transferredAmount = ethers.formatUnits(
      parsed.args.value,
      token === "USDC" ? 6 : 18
    );

    if (transferredAmount !== String(amount)) {
      // Wrong amount — mark failed or flag for review
      await pool.query(
        "UPDATE payments SET status = 'failed' WHERE id = $1",
        [id]
      );
      return;
    }

    // Payment confirmed
    await pool.query(
      `UPDATE payments SET status = 'confirmed', confirmations = $1, confirmed_at = NOW() WHERE id = $2`,
      [receipt.confirmations, id]
    );

    // Mark the associated sale as confirmed
    if (payment.sale_id) {
      await pool.query(
        "UPDATE sales SET status = 'confirmed', confirmed_at = $1 WHERE id = $2",
        [Date.now(), payment.sale_id]
      );
    }

    console.log(`[payment-watcher] Payment ${id} confirmed (${amount} ${token} on ${chain})`);
  } catch (err) {
    console.error(`[payment-watcher] Error checking payment ${id}:`, err.message);
  }
}

async function poll() {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM payments WHERE status = 'pending' AND tx_hash IS NOT NULL"
    );
    for (const payment of rows) {
      await checkPayment(payment);
    }
  } catch (err) {
    console.error("[payment-watcher] Poll error:", err.message);
  }
}

export function startPaymentWatcher() {
  console.log("[payment-watcher] Starting (poll every " + POLL_INTERVAL_MS / 1000 + "s)");
  poll(); // immediate first check
  setInterval(poll, POLL_INTERVAL_MS);
}
