import "dotenv/config";
import express from "express";
import cors from "cors";
import pg from "pg";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { blake2b } from "blakejs";
import * as ergoWasm from "ergo-lib-wasm-nodejs";
import { verifyMessage } from "ethers";

const { Pool } = pg;

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "24h";
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 min
const NETWORK_PREFIX = 0x00; // Nautilus always uses Network.Mainnet (= 0) for ErgoMessage.fromData()

if (!process.env.JWT_SECRET) {
  console.warn("WARNING: JWT_SECRET not set — using ephemeral key. Sessions invalidate on restart.");
}

// Connection priority: DATABASE_URL > individual PGHOST/PGUSER etc.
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

pool.on("error", (err) => console.error("PG pool error:", err.message));

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

let ready = false;

// ── Migration ───────────────────────────────────────────────────────
async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price TEXT NOT NULL,
      seller_address TEXT NOT NULL,
      image_url TEXT,
      image_cid TEXT,
      created_at BIGINT NOT NULL,
      cid TEXT,
      asset_class TEXT,
      jurisdiction TEXT,
      planned_sales_volume TEXT,
      accepted_mediators JSONB DEFAULT '[]'::jsonb
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      buyer_address TEXT NOT NULL,
      seller_address TEXT NOT NULL,
      mediator_address TEXT NOT NULL DEFAULT '',
      price TEXT NOT NULL,
      nft_id TEXT,
      tx_id TEXT,
      escrow_box_id TEXT,
      reserve_box_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at BIGINT NOT NULL,
      claimed_at BIGINT,
      confirmed_at BIGINT,
      disputed_at BIGINT,
      resolved_at BIGINT
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      sale_id TEXT NOT NULL,
      sender_address TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      sale_id TEXT NOT NULL,
      seller_address TEXT NOT NULL,
      reviewer_address TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      text TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_challenges (
      address TEXT NOT NULL,
      challenge TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS active_sessions (
      jti TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      issued_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL
    );
  `);

  await pool.query("CREATE INDEX IF NOT EXISTS idx_sales_buyer ON sales(buyer_address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_sales_seller ON sales(seller_address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_messages_sale ON messages(sale_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_reviews_seller ON reviews(seller_address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_auth_challenges_addr ON auth_challenges(address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_auth_challenges_expires ON auth_challenges(expires_at)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_sessions_address ON active_sessions(address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_sessions_expires ON active_sessions(expires_at)");

  // Ergopay requests for EIP-0020
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ergopay_requests (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      address TEXT,
      challenge_id TEXT,
      challenge_hex TEXT,
      reduced_tx_base64 TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      signature TEXT,
      tx_id TEXT,
      token TEXT,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_ergopay_req_status ON ergopay_requests(status)");

  // Phase 2: multi-chain payments
  await pool.query(`
    ALTER TABLE listings ADD COLUMN IF NOT EXISTS price_usd NUMERIC(20, 6) NOT NULL DEFAULT 0;
  `).catch(() => { /* column may already exist */ });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      sale_id TEXT REFERENCES sales(id),
      chain VARCHAR(20) NOT NULL,
      token VARCHAR(20) NOT NULL,
      amount NUMERIC(20, 6) NOT NULL,
      from_address VARCHAR(200) NOT NULL,
      to_address VARCHAR(200) NOT NULL,
      tx_hash VARCHAR(200),
      status VARCHAR(20) DEFAULT 'pending',
      confirmations INT DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      confirmed_at TIMESTAMPTZ
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_payments_sale ON payments(sale_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status)");
}

// ── Query helpers ───────────────────────────────────────────────────
async function all(table) {
  const { rows } = await pool.query(`SELECT * FROM ${table} ORDER BY created_at DESC`);
  return rows;
}

async function getById(table, id) {
  const { rows } = await pool.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  return rows[0] || null;
}

async function insert(table, row) {
  const keys = Object.keys(row);
  const cols = keys.join(", ");
  const vals = keys.map((_, i) => `$${i + 1}`).join(", ");
  await pool.query(`INSERT INTO ${table} (${cols}) VALUES (${vals})`, Object.values(row));
}

// ── Row mappers ─────────────────────────────────────────────────────
function listingFromRow(row) {
  return {
    id: row.id, title: row.title, description: row.description,
    price: row.price, priceUsd: row.price_usd || undefined,
    sellerAddress: row.seller_address,
    imageUrl: row.image_url || undefined, imageCid: row.image_cid || undefined,
    createdAt: row.created_at, cid: row.cid || undefined,
    assetClass: row.asset_class || undefined, jurisdiction: row.jurisdiction || undefined,
    plannedSalesVolume: row.planned_sales_volume || undefined,
    acceptedMediators: row.accepted_mediators || [],
  };
}

function saleFromRow(row) {
  return {
    id: row.id, listingId: row.listing_id,
    buyerAddress: row.buyer_address, sellerAddress: row.seller_address,
    mediatorAddress: row.mediator_address, price: row.price,
    nftId: row.nft_id || undefined, txId: row.tx_id || undefined,
    escrowBoxId: row.escrow_box_id || undefined,
    reserveBoxId: row.reserve_box_id || undefined,
    status: row.status, createdAt: row.created_at,
    claimedAt: row.claimed_at || undefined, confirmedAt: row.confirmed_at || undefined,
    disputedAt: row.disputed_at || undefined, resolvedAt: row.resolved_at || undefined,
  };
}

const TABLE = { listings: { out: listingFromRow }, sales: { out: saleFromRow } };

// ── Auth helpers ────────────────────────────────────────────────────
function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing or invalid token" });
  }
  let payload;
  try {
    payload = jwt.verify(header.slice(7), JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Token expired or invalid" });
  }
  // Verify session still active (not revoked)
  pool.query("SELECT 1 FROM active_sessions WHERE jti = $1 AND expires_at > $2", [payload.jti, Date.now()])
    .then(({ rowCount }) => {
      if (rowCount === 0) return res.status(401).json({ error: "Session revoked" });
      req.auth = { address: payload.address, jti: payload.jti };
      next();
    })
    .catch(() => res.status(500).json({ error: "Session check failed" }));
}

// For routes where address in body must match the authenticated user
function requireOwnership(addressField) {
  return (req, res, next) => {
    const claimedAddr = req.body[addressField];
    if (!claimedAddr || claimedAddr !== req.auth.address) {
      return res.status(403).json({ error: `Address mismatch: ${addressField} must match authenticated wallet` });
    }
    next();
  };
}

// Clean up expired challenges and sessions every 10 min
setInterval(async () => {
  try {
    await pool.query("DELETE FROM auth_challenges WHERE expires_at < $1", [Date.now()]);
    await pool.query("DELETE FROM active_sessions WHERE expires_at < $1", [Date.now()]);
  } catch { /* ignore */ }
}, 10 * 60 * 1000);

// ── Auth routes ─────────────────────────────────────────────────────

// Step 1: Request a challenge nonce
app.post("/api/auth/challenge", async (req, res) => {
  try {
    const { address } = req.body;
    if (!address || typeof address !== "string") {
      return res.status(400).json({ error: "Missing address" });
    }
    // Clean old challenges for this address
    await pool.query("DELETE FROM auth_challenges WHERE address = $1", [address]);
    const challenge = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    await pool.query(
      "INSERT INTO auth_challenges (address, challenge, created_at, expires_at) VALUES ($1, $2, $3, $4)",
      [address, challenge, now, now + CHALLENGE_TTL_MS]
    );
    res.json({ challenge });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Step 2: Verify signature and issue JWT
app.post("/api/auth/verify", async (req, res) => {
  try {
    const { address, signature } = req.body;
    if (!address || !signature) {
      return res.status(400).json({ error: "Missing address or signature" });
    }
    // Fetch challenge
    const { rows } = await pool.query(
      "SELECT challenge FROM auth_challenges WHERE address = $1 AND expires_at > $2 ORDER BY created_at DESC LIMIT 1",
      [address, Date.now()]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: "No valid challenge. Request a new one." });
    }
    const challenge = rows[0].challenge;

    // Verify signature via ergo-lib-wasm
    let valid;
    try {
      const addr = ergoWasm.Address.from_base58(address);
      const challengeBytes = Buffer.from(challenge, "hex");
      const hash = Buffer.from(blake2b(challengeBytes, null, 32));
      const eip44Payload = Buffer.concat([Buffer.from([0x00, NETWORK_PREFIX]), hash]);
      const sigBytes = Buffer.from(signature, "hex");
      valid = ergoWasm.verify_signature(addr, eip44Payload, sigBytes);
    } catch {
      return res.status(400).json({ error: "Invalid address or signature format" });
    }

    if (!valid) {
      return res.status(401).json({ error: "Signature does not match address" });
    }

    // Delete used challenge
    await pool.query("DELETE FROM auth_challenges WHERE address = $1", [address]);

    // Issue JWT with unique session id
    const jti = crypto.randomUUID();
    const issuedAt = Date.now();
    const token = jwt.sign({ address, jti }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    // Parse JWT_EXPIRES_IN to milliseconds for DB storage
    const match = String(JWT_EXPIRES_IN).match(/^(\d+)([smhd])$/);
    const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
    const ttlMs = match ? parseInt(match[1]) * (multipliers[match[2]] || 3600000) : 86400000;
    await pool.query(
      "INSERT INTO active_sessions (jti, address, issued_at, expires_at) VALUES ($1, $2, $3, $4)",
      [jti, address, issuedAt, issuedAt + ttlMs]
    );
    res.json({ token, expiresIn: JWT_EXPIRES_IN });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Logout: revoke session
app.post("/api/auth/logout", authenticate, async (req, res) => {
  try {
    await pool.query("DELETE FROM active_sessions WHERE jti = $1", [req.auth.jti]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── EVM Auth routes ──────────────────────────────────────────────────

app.post("/api/auth/evm-challenge", async (req, res) => {
  try {
    const { address } = req.body;
    if (!address || typeof address !== "string") {
      return res.status(400).json({ error: "Missing address" });
    }
    await pool.query("DELETE FROM auth_challenges WHERE address = $1", [address]);
    const challenge = "0x" + crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    await pool.query(
      "INSERT INTO auth_challenges (address, challenge, created_at, expires_at) VALUES ($1, $2, $3, $4)",
      [address, challenge, now, now + CHALLENGE_TTL_MS]
    );
    res.json({ challenge });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/auth/evm-verify", async (req, res) => {
  try {
    const { address, signature, chainId } = req.body;
    if (!address || !signature) {
      return res.status(400).json({ error: "Missing address or signature" });
    }
    const { rows } = await pool.query(
      "SELECT challenge FROM auth_challenges WHERE address = $1 AND expires_at > $2 ORDER BY created_at DESC LIMIT 1",
      [address, Date.now()]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: "No valid challenge. Request a new one." });
    }
    const challenge = rows[0].challenge;

    let recovered;
    try {
      recovered = verifyMessage(challenge, signature);
    } catch {
      return res.status(400).json({ error: "Invalid signature format" });
    }

    if (recovered.toLowerCase() !== address.toLowerCase()) {
      return res.status(401).json({ error: "Signature does not match address" });
    }

    await pool.query("DELETE FROM auth_challenges WHERE address = $1", [address]);

    const jti = crypto.randomUUID();
    const issuedAt = Date.now();
    const token = jwt.sign({ address, chain: "evm", jti }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const match = String(JWT_EXPIRES_IN).match(/^(\d+)([smhd])$/);
    const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
    const ttlMs = match ? parseInt(match[1]) * (multipliers[match[2]] || 3600000) : 86400000;
    await pool.query(
      "INSERT INTO active_sessions (jti, address, issued_at, expires_at) VALUES ($1, $2, $3, $4)",
      [jti, address, issuedAt, issuedAt + ttlMs]
    );
    res.json({ token, expiresIn: JWT_EXPIRES_IN });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── USE price oracle ─────────────────────────────────────────────────
app.get("/api/use-price", async (_req, res) => {
  try {
    // TODO: fetch real USE/USD price from an oracle
    // For now return 1.0 (1 USE ≈ 1 USD) as a placeholder
    res.json({ price: 1.0, currency: "USD", token: "USE", updatedAt: Date.now() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Health ──────────────────────────────────────────────────────────
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: ready ? "ready" : "connecting" });
  } catch {
    res.json({ status: "offline" });
  }
});

// ── Ergo Explorer Proxy ─────────────────────────────────────────────
const ERGO_MAINNET_API = "https://api.ergoplatform.com";
const ERGO_TESTNET_API = "https://testnet-api.ergoplatform.com";

function ergoApiUrl(network) {
  return network === "testnet" ? ERGO_TESTNET_API : ERGO_MAINNET_API;
}

app.get("/api/ergo/transactions/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const network = req.query.network || "mainnet";
    const limit = parseInt(req.query.limit || "3", 10);
    const apiRes = await fetch(
      `${ergoApiUrl(network)}/api/v1/addresses/${address}/transactions?limit=${limit}&offset=0`
    );
    if (!apiRes.ok) return res.status(apiRes.status).json({ error: "Ergo API error" });
    const data = await apiRes.json();
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.get("/api/ergo/balance/:address", async (req, res) => {
  try {
    const { address } = req.params;
    const network = req.query.network || "mainnet";
    const apiRes = await fetch(
      `${ergoApiUrl(network)}/api/v1/addresses/${address}/balance`
    );
    if (!apiRes.ok) return res.status(apiRes.status).json({ error: "Ergo API error" });
    const data = await apiRes.json();
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// ── Listings ────────────────────────────────────────────────────────
app.get("/api/listings", async (_req, res) => {
  const rows = await all("listings");
  res.json(rows.map(TABLE.listings.out));
});

app.get("/api/listings/:id", async (req, res) => {
  const row = await getById("listings", req.params.id);
  if (!row) return res.status(404).json({ error: "Listing not found" });
  res.json(TABLE.listings.out(row));
});

app.post("/api/listings", authenticate, requireOwnership("sellerAddress"), async (req, res) => {
  try {
    const l = req.body;
    if (!l || !l.id) return res.status(400).json({ error: "Missing listing id" });
    await insert("listings", {
      id: l.id, title: l.title || "", description: l.description || "",
      price: l.price || "0", seller_address: l.sellerAddress || "",
      image_url: l.imageUrl || null, image_cid: l.imageCid || null,
      created_at: l.createdAt || Date.now(), cid: l.cid || null,
      asset_class: l.assetClass || null, jurisdiction: l.jurisdiction || null,
      planned_sales_volume: l.plannedSalesVolume || null,
      accepted_mediators: JSON.stringify(l.acceptedMediators || []),
    });
    res.json({ cid: l.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Sales ───────────────────────────────────────────────────────────
app.get("/api/sales", async (_req, res) => {
  const rows = await all("sales");
  res.json(rows.map(TABLE.sales.out));
});

app.get("/api/sales/:id", async (req, res) => {
  const row = await getById("sales", req.params.id);
  if (!row) return res.status(404).json({ error: "Sale not found" });
  res.json(TABLE.sales.out(row));
});

// Both buyer and seller can create a sale record (buyer initiates via escrow)
app.post("/api/sales", authenticate, async (req, res) => {
  try {
    const s = req.body;
    if (!s || !s.id) return res.status(400).json({ error: "Missing sale id" });
    // The authenticated user must be either buyer or seller
    if (s.buyerAddress !== req.auth.address && s.sellerAddress !== req.auth.address) {
      return res.status(403).json({ error: "Must be buyer or seller to create sale" });
    }
    await insert("sales", {
      id: s.id, listing_id: s.listingId || "",
      buyer_address: s.buyerAddress || "", seller_address: s.sellerAddress || "",
      mediator_address: s.mediatorAddress || "", price: s.price || "0",
      nft_id: s.nftId || null, tx_id: s.txId || null,
      escrow_box_id: s.escrowBoxId || null, reserve_box_id: s.reserveBoxId || null,
      status: s.status || "pending", created_at: s.createdAt || Date.now(),
      claimed_at: s.claimedAt || null, confirmed_at: s.confirmedAt || null,
      disputed_at: s.disputedAt || null, resolved_at: s.resolvedAt || null,
    });
    res.json({ id: s.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.put("/api/sales/:id", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Verify the user is participant in this sale
    const { rows: existing } = await pool.query(
      "SELECT buyer_address, seller_address FROM sales WHERE id = $1", [id]
    );
    if (existing.length === 0) return res.status(404).json({ error: "Sale not found" });
    const sale = existing[0];
    if (sale.buyer_address !== req.auth.address && sale.seller_address !== req.auth.address) {
      return res.status(403).json({ error: "Not a participant in this sale" });
    }

    const fieldMap = {
      nftId: "nft_id", txId: "tx_id", escrowBoxId: "escrow_box_id",
      reserveBoxId: "reserve_box_id", status: "status",
      claimedAt: "claimed_at", confirmedAt: "confirmed_at",
      disputedAt: "disputed_at", resolvedAt: "resolved_at",
    };
    const setEntries = [];
    const params = [];
    let idx = 1;
    for (const [camel, snake] of Object.entries(fieldMap)) {
      if (updates[camel] !== undefined) {
        setEntries.push(`${snake} = $${idx++}`);
        params.push(updates[camel]);
      }
    }
    if (setEntries.length === 0) return res.status(400).json({ error: "No fields to update" });
    params.push(id);
    const { rowCount } = await pool.query(
      `UPDATE sales SET ${setEntries.join(", ")} WHERE id = $${idx}`, params
    );
    if (rowCount === 0) return res.status(404).json({ error: "Sale not found" });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Messages ────────────────────────────────────────────────────────
app.get("/api/messages/:saleId", async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM messages WHERE sale_id = $1 ORDER BY created_at ASC", [req.params.saleId]
  );
  res.json(rows);
});

app.post("/api/messages", authenticate, requireOwnership("senderAddress"), async (req, res) => {
  try {
    const m = req.body;
    if (!m || !m.id || !m.saleId) return res.status(400).json({ error: "Missing message id or saleId" });
    await insert("messages", {
      id: m.id, sale_id: m.saleId, sender_address: m.senderAddress || "",
      text: m.text || "", created_at: m.createdAt || Date.now(),
    });
    res.json({ id: m.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Reviews ─────────────────────────────────────────────────────────
app.get("/api/reviews/:sellerAddress", async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM reviews WHERE seller_address = $1 ORDER BY created_at DESC", [req.params.sellerAddress]
  );
  res.json(rows);
});

app.post("/api/reviews", authenticate, requireOwnership("reviewerAddress"), async (req, res) => {
  try {
    const r = req.body;
    if (!r || !r.id) return res.status(400).json({ error: "Missing review id" });
    await insert("reviews", {
      id: r.id, listing_id: r.listingId || "", sale_id: r.saleId || "",
      seller_address: r.sellerAddress || "", reviewer_address: r.reviewerAddress || "",
      rating: r.rating || 5, text: r.text || "", created_at: r.createdAt || Date.now(),
    });
    res.json({ id: r.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Payment routes ───────────────────────────────────────────────────
app.post("/api/payments", authenticate, async (req, res) => {
  try {
    const p = req.body;
    if (!p || !p.saleId || !p.chain || !p.token || !p.amount) {
      return res.status(400).json({ error: "Missing required payment fields" });
    }
    const { rows } = await pool.query(
      `INSERT INTO payments (sale_id, chain, token, amount, from_address, to_address, tx_hash, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending') RETURNING id`,
      [p.saleId, p.chain, p.token, p.amount, p.fromAddress, p.toAddress, p.txHash || null]
    );
    res.json({ id: rows[0].id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/payments/:saleId", async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM payments WHERE sale_id = $1 ORDER BY created_at DESC",
    [req.params.saleId]
  );
  res.json(rows);
});

// ── Start Payment Watcher ────────────────────────────────────────────
import("./services/payment-watcher.js").then(({ startPaymentWatcher }) => {
  startPaymentWatcher();
}).catch((err) => {
  console.error("Failed to start payment watcher:", err.message);
});

// ── ErgoPay (EIP-0020) ──────────────────────────────────────────────

// ── ErgoPay Auth ──────────────────────────────────────

// Create an ErgoPay auth challenge (no address needed — wallet provides it)
app.post("/api/ergopay/challenge", async (req, res) => {
  try {
    const requestId = crypto.randomUUID();
    const challengeHex = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const expiresAt = now + CHALLENGE_TTL_MS;

    await pool.query(
      "INSERT INTO ergopay_requests (id, type, challenge_hex, status, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [requestId, "auth", challengeHex, "pending", now, expiresAt]
    );

    const ergopayPath = `/api/ergopay/auth/${requestId}`;
    const callbackUrl = encodeURIComponent(`http://144.31.233.57:4000/api/ergopay/callback?requestId=${requestId}`);
    const ergopayUrl = `ergopay://144.31.233.57:4000${ergopayPath}?callbackUrl=${callbackUrl}`;

    res.json({ requestId, ergopayUrl, qrContent: ergopayUrl, expiresAt });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Serve ErgoPayResponse for auth (fetched by mobile wallet)
app.get("/api/ergopay/auth/:requestId", async (req, res) => {
  try {
    const { requestId } = req.params;
    const { rows } = await pool.query(
      "SELECT * FROM ergopay_requests WHERE id = $1 AND type = 'auth' AND expires_at > $2",
      [requestId, Date.now()]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Request not found or expired" });
    }
    const r = rows[0];
    const ergoPayResponse = {
      message: "Sign this message to authenticate with Mahadex marketplace",
      messageSeverity: "INFORMATION",
      address: r.address || undefined,
      signMessage: {
        message: `Mahadex authentication\n\nChallenge: ${r.challenge_hex}`,
        messageHex: r.challenge_hex,
      },
    };
    res.json(ergoPayResponse);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Poll auth status
app.get("/api/ergopay/auth/status/:requestId", async (req, res) => {
  try {
    const { requestId } = req.params;
    const { rows } = await pool.query(
      "SELECT status, token, address, signature FROM ergopay_requests WHERE id = $1",
      [requestId]
    );
    if (rows.length === 0) return res.json({ status: "expired" });
    const r = rows[0];
    if (r.status === "signed" && r.token) {
      return res.json({ status: "ready", token: r.token, address: r.address });
    }
    res.json({ status: r.status });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── ErgoPay Payment ────────────────────────────────────

// Build unsigned escrow tx for ErgoPay (buyer signs on mobile)
app.post("/api/ergopay/build-escrow", authenticate, async (req, res) => {
  try {
    const { buyerAddress, sellerAddress, mediatorAddress, price, network } = req.body;
    if (!buyerAddress || !sellerAddress || !price) {
      return res.status(400).json({ error: "Missing required fields: buyerAddress, sellerAddress, price" });
    }

    // Fetch buyer UTXOs from Explorer
    const apiUrl = network === "testnet" ? "https://testnet-api.ergoplatform.com" : "https://api.ergoplatform.com";
    const utxoRes = await fetch(`${apiUrl}/api/v1/addresses/${buyerAddress}/boxes/unspent?limit=100`);
    if (!utxoRes.ok) return res.status(502).json({ error: "Failed to fetch UTXOs from Ergo Explorer" });
    const utxoData = await utxoRes.json();
    const utxos = utxoData.items || [];
    if (utxos.length === 0) return res.status(400).json({ error: "No unspent boxes found for this address" });

    const heightRes = await fetch(`${apiUrl}/api/v1/network/state`);
    if (!heightRes.ok) return res.status(502).json({ error: "Failed to fetch network state" });
    const stateData = await heightRes.json();
    const height = stateData.height || 0;

    // Build unsigned tx using ergo-lib-wasm
    const priceNano = BigInt(Math.floor(parseFloat(price) * 1_000_000_000));
    const minerFeeNano = 1_100_000n;
    const totalNeeded = priceNano + minerFeeNano;

    // Create ErgoBox objects from UTXOs
    const ergoBoxes = utxos.map((u) => {
      const ergoTree = u.ergoTree || u.outputScript || "";
      return ergoWasm.ErgoBox.from_json(JSON.stringify({
        boxId: u.boxId,
        transactionId: u.transactionId || u.txId,
        index: u.index,
        ergoTree,
        creationHeight: u.creationHeight || height,
        value: (u.value || 0).toString(),
        assets: (u.assets || []).map((a) => ({ tokenId: a.tokenId, amount: a.amount.toString() })),
        additionalRegisters: u.additionalRegisters || {},
        confirmed: true,
      }));
    });

    // Select boxes
    const targetAmount = ergoWasm.BoxValue.from_i64(ergoWasm.I64.from_str(totalNeeded.toString()));
    const selector = new ergoWasm.SimpleBoxSelector();
    const boxSelection = selector.select(ergoBoxes, targetAmount, new ergoWasm.Tokens());

    // Build outputs
    const outputs = ergoWasm.ErgoBoxAssetsDataList.empty();

    // Escrow output
    const escrowConfig = network === "testnet"
      ? { contract: ESCROW_CONTRACT_TESTNET, claimBy: 200, inspection: 1440 }
      : { contract: ESCROW_CONTRACT_MAINNET, claimBy: 200, inspection: 1440 };

    const escrowTree = ergoWasm.ErgoTree.from_base16_bytes(escrowConfig.contract);
    const escrowBuilder = new ergoWasm.ErgoBoxCandidateBuilder(
      ergoWasm.BoxValue.from_i64(ergoWasm.I64.from_str(priceNano.toString())),
      escrowTree,
      height
    );

    // Set registers for escrow
    const sellerBytes = ergoWasm.Address.from_base58(sellerAddress).script();
    const buyerBytes = ergoWasm.Address.from_base58(buyerAddress).script();
    const mediatorBytes = mediatorAddress
      ? ergoWasm.Address.from_base58(mediatorAddress).script()
      : new Uint8Array(33);

    const encodeSigmaProp = (pkBytes) => {
      const parts = [0x07, 0x01, 0xcd, ...pkBytes];
      return Array.from(parts).map((b) => b.toString(16).padStart(2, "0")).join("");
    };

    const encodeInt = (value) => {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setBigInt64(0, BigInt(Math.floor(value)), false);
      return "04" + Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    };

    escrowBuilder.set_register_value(4, ergoWasm.Constant.from_ergo_tree(
      ergoWasm.ErgoTree.from_base16_bytes(encodeSigmaProp(sellerBytes))
    ));
    escrowBuilder.set_register_value(5, ergoWasm.Constant.from_ergo_tree(
      ergoWasm.ErgoTree.from_base16_bytes(encodeSigmaProp(buyerBytes))
    ));
    escrowBuilder.set_register_value(6, ergoWasm.Constant.from_ergo_tree(
      ergoWasm.ErgoTree.from_base16_bytes(encodeSigmaProp(mediatorBytes))
    ));
    escrowBuilder.set_register_value(7, ergoWasm.Constant.from_ergo_tree(
      ergoWasm.ErgoTree.from_base16_bytes(encodeInt(0))
    ));
    escrowBuilder.set_register_value(8, ergoWasm.Constant.from_ergo_tree(
      ergoWasm.ErgoTree.from_base16_bytes(encodeInt(height + escrowConfig.claimBy))
    ));
    escrowBuilder.set_register_value(9, ergoWasm.Constant.from_ergo_tree(
      ergoWasm.ErgoTree.from_base16_bytes(encodeInt(escrowConfig.inspection))
    ));

    outputs.add(escrowBuilder.build());

    // Change output if needed
    const selectedSum = boxSelection.sum_value().as_i64();
    const changeAmount = ergoWasm.I64.from_str(
      (BigInt(selectedSum.to_str()) - totalNeeded).toString()
    );
    if (BigInt(changeAmount.to_str()) > minerFeeNano) {
      const changeTree = ergoWasm.Address.from_base58(buyerAddress).to_ergo_tree();
      const changeBuilder = new ergoWasm.ErgoBoxCandidateBuilder(
        ergoWasm.BoxValue.from_i64(changeAmount),
        changeTree,
        height
      );
      const selectedTokens = boxSelection.sum_token_amounts();
      outputs.add(changeBuilder.build());
    }

    // Build unsigned transaction
    const txBuilder = new ergoWasm.TxBuilder(
      boxSelection,
      outputs,
      height,
      minerFeeNano.toString()
    );
    txBuilder.set_fee(ergoWasm.BoxValue.from_i64(
      ergoWasm.I64.from_str(minerFeeNano.toString())
    ));
    const unsignedTx = txBuilder.build();

    // Create reduced transaction (remove proofs)
    const stateContext = new ergoWasm.ErgoStateContext(
      new ergoWasm.PreHeader(),
      new ergoWasm.BlockHeaders()
    );
    const reducedTx = ergoWasm.ReducedTransaction.from_unsigned_tx(unsignedTx);

    // Serialize and base64 encode
    const txBytes = reducedTx.serialize();
    // For ergo-lib-wasm, serialize returns the bytes directly
    // Need to convert to base64
    const txBase64 = Buffer.from(txBytes).toString("base64");

    // Store the request
    const requestId = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = now + 3600000; // 1 hour

    await pool.query(
      "INSERT INTO ergopay_requests (id, type, address, reduced_tx_base64, status, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [requestId, "pay", buyerAddress, txBase64, "pending", now, expiresAt]
    );

    const ergopayPath = `/api/ergopay/pay/${requestId}`;
    const callbackUrl = encodeURIComponent(`http://144.31.233.57:4000/api/ergopay/callback?requestId=${requestId}`);
    const ergopayUrl = `ergopay://144.31.233.57:4000${ergopayPath}?callbackUrl=${callbackUrl}`;

    res.json({ requestId, ergopayUrl, qrContent: ergopayUrl, expiresAt });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Serve ErgoPayResponse for payment (fetched by mobile wallet)
app.get("/api/ergopay/pay/:requestId", async (req, res) => {
  try {
    const { requestId } = req.params;
    const { rows } = await pool.query(
      "SELECT * FROM ergopay_requests WHERE id = $1 AND type = 'pay' AND expires_at > $2",
      [requestId, Date.now()]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Payment request not found or expired" });
    }
    const r = rows[0];
    const ergoPayResponse = {
      message: "Sign this transaction to complete your purchase on Mahadex",
      messageSeverity: "INFORMATION",
      address: r.address,
      reducedTransaction: r.reduced_tx_base64,
    };
    res.json(ergoPayResponse);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Poll payment status
app.get("/api/ergopay/pay/status/:requestId", async (req, res) => {
  try {
    const { requestId } = req.params;
    const { rows } = await pool.query(
      "SELECT status, tx_id FROM ergopay_requests WHERE id = $1",
      [requestId]
    );
    if (rows.length === 0) return res.json({ status: "expired" });
    const r = rows[0];
    if (r.status === "submitted" && r.tx_id) {
      return res.json({ status: "submitted", txId: r.tx_id });
    }
    res.json({ status: r.status });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── ErgoPay Callback ────────────────────────────────────

// Called by mobile wallet after signing (via redirect)
app.all("/api/ergopay/callback", async (req, res) => {
  try {
    const params = req.method === "POST" ? req.body : req.query;
    const { requestId, address, signature, txId } = params;
    if (!requestId) return res.status(400).json({ error: "Missing requestId" });

    const { rows } = await pool.query(
      "SELECT * FROM ergopay_requests WHERE id = $1",
      [requestId]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Request not found" });
    const r = rows[0];

    if (r.type === "auth" && signature && address) {
      // Verify the signature (EIP-44)
      try {
        const addr = ergoWasm.Address.from_base58(address);
        const challengeBytes = Buffer.from(r.challenge_hex, "hex");
        const hash = Buffer.from(blake2b(challengeBytes, null, 32));
        const eip44Payload = Buffer.concat([Buffer.from([0x00, NETWORK_PREFIX]), hash]);
        const sigBytes = Buffer.from(signature, "hex");
        const valid = ergoWasm.verify_signature(addr, eip44Payload, sigBytes);

        if (!valid) {
          await pool.query("UPDATE ergopay_requests SET status = 'failed' WHERE id = $1", [requestId]);
          // Redirect with error
          return res.redirect(`http://144.31.233.57:4000/ergopay-callback?status=failed&reason=invalid-signature`);
        }

        // Issue JWT
        const jti = crypto.randomUUID();
        const issuedAt = Date.now();
        const token = jwt.sign({ address, jti }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
        const match = String(JWT_EXPIRES_IN).match(/^(\d+)([smhd])$/);
        const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
        const ttlMs = match ? parseInt(match[1]) * (multipliers[match[2]] || 3600000) : 86400000;

        await pool.query(
          "INSERT INTO active_sessions (jti, address, issued_at, expires_at) VALUES ($1, $2, $3, $4)",
          [jti, address, issuedAt, issuedAt + ttlMs]
        );

        await pool.query(
          "UPDATE ergopay_requests SET status = 'signed', address = $2, signature = $3, token = $4 WHERE id = $1",
          [requestId, address, signature, token]
        );

        return res.redirect(`http://144.31.233.57:4000/ergopay-callback?status=success`);
      } catch (e) {
        await pool.query("UPDATE ergopay_requests SET status = 'failed' WHERE id = $1", [requestId]);
        return res.redirect(`http://144.31.233.57:4000/ergopay-callback?status=failed&reason=${encodeURIComponent(e.message)}`);
      }
    }

    if (r.type === "pay" && txId) {
      await pool.query(
        "UPDATE ergopay_requests SET status = 'submitted', tx_id = $2 WHERE id = $1",
        [requestId, txId]
      );
      return res.redirect(`http://144.31.233.57:4000/ergopay-callback?status=submitted&txId=${txId}`);
    }

    // Fallback: unknown request type or missing params
    res.redirect(`http://144.31.233.57:4000/ergopay-callback?status=pending`);
  } catch (err) {
    res.redirect(`http://144.31.233.57:4000/ergopay-callback?status=failed&reason=${encodeURIComponent(err.message)}`);
  }
});

// ── ErgoPay callback status page ────────────────────────
app.get("/ergopay-callback", (req, res) => {
  const { status, reason } = req.query;
  const icon = status === "success" || status === "submitted"
    ? `<svg style="width:64px;height:64px;color:#34d399" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>`
    : `<svg style="width:64px;height:64px;color:#f87171" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`;
  const msg = status === "success"
    ? "Authentication successful! You can close this window."
    : status === "submitted"
    ? "Transaction submitted! You can close this window."
    : status === "failed"
    ? `Failed: ${reason || "Unknown error"}`
    : "Processing...";
  res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mahadex - ErgoPay</title><style>body{background:#030712;color:#fff;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif}
.card{background:linear-gradient(to bottom,#111827,#030712);border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:32px;text-align:center;max-width:360px}
p{color:#9ca3af;font-size:14px;line-height:1.5}</style></head><body>
<div class="card"><div style="margin-bottom:20px">${icon}</div>
<p>${msg}</p><p style="font-size:12px;color:#4b5563">Mahadex &middot; ErgoPay</p></div></body></html>`);
});

// Clean up expired ergopay requests
setInterval(async () => {
  try {
    await pool.query("DELETE FROM ergopay_requests WHERE expires_at < $1", [Date.now()]);
  } catch { /* ignore */ }
}, 10 * 60 * 1000);

// ── Init ────────────────────────────────────────────────────────────
try {
  await migrate();
  ready = true;
  const { rows } = await pool.query(
    "SELECT (SELECT count(*) FROM listings) AS l, (SELECT count(*) FROM sales) AS s, (SELECT count(*) FROM messages) AS m, (SELECT count(*) FROM reviews) AS r"
  );
  const c = rows[0];
  console.log(`Loaded ${c.l} listings, ${c.s} sales, ${c.m} messages, ${c.r} reviews`);
} catch (err) {
  console.error("Migration failed:", err);
  process.exit(1);
}

app.listen(PORT, () => console.log(`Mahadex API on :${PORT} with wallet auth`));
