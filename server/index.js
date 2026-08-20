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

  // Voting module
  await pool.query(`
    CREATE TABLE IF NOT EXISTS votes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      purpose TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('peer_review','deal_weighted','hybrid')),
      creator_address TEXT NOT NULL,
      start_at BIGINT NOT NULL,
      end_at BIGINT NOT NULL,
      status TEXT DEFAULT 'active' CHECK (status IN ('active','closed','cancelled')),
      metadata JSONB DEFAULT '{}'::jsonb,
      result JSONB,
      created_at BIGINT NOT NULL
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vote_options (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      vote_id UUID NOT NULL REFERENCES votes(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      description TEXT DEFAULT '',
      target_address TEXT
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS votes_cast (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      vote_id UUID NOT NULL REFERENCES votes(id) ON DELETE CASCADE,
      option_id UUID NOT NULL REFERENCES vote_options(id) ON DELETE CASCADE,
      voter_address TEXT NOT NULL,
      weight NUMERIC(20,6) NOT NULL DEFAULT 1,
      signature TEXT,
      created_at BIGINT NOT NULL,
      UNIQUE(vote_id, voter_address)
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mediator_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      applicant_address TEXT NOT NULL,
      name TEXT NOT NULL,
      bio TEXT DEFAULT '',
      description TEXT NOT NULL,
      passport_images JSONB DEFAULT '[]'::jsonb,
      bond_tx_id TEXT,
      bond_amount TEXT,
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending','voting','approved','rejected')),
      vote_id UUID REFERENCES votes(id),
      created_at BIGINT NOT NULL,
      resolved_at BIGINT
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_vote_options_vote ON vote_options(vote_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_votes_cast_vote ON votes_cast(vote_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_votes_cast_voter ON votes_cast(voter_address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_mediator_applications_status ON mediator_applications(status)");

  // Roles: admins (admin = mediator + moderation powers). Populated manually via SQL.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      address TEXT PRIMARY KEY,
      created_at BIGINT NOT NULL
    );
  `);

  // ── Ad / Promoted listings ──────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS promoted_listings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      seller_address TEXT NOT NULL,
      budget NUMERIC(20, 6) NOT NULL DEFAULT 0,
      cost_per_view NUMERIC(20, 6) NOT NULL DEFAULT 0.01,
      total_views INTEGER NOT NULL DEFAULT 0,
      total_spent NUMERIC(20, 6) NOT NULL DEFAULT 0,
      status TEXT DEFAULT 'active' CHECK (status IN ('active','paused','completed','cancelled')),
      promoted_at BIGINT NOT NULL,
      expires_at BIGINT,
      created_at BIGINT NOT NULL
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_promoted_listings_seller ON promoted_listings(seller_address)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_promoted_listings_status ON promoted_listings(status)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_promoted_listings_listing ON promoted_listings(listing_id)");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS listing_views (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      viewer_fingerprint TEXT NOT NULL,
      viewer_address TEXT,
      category TEXT,
      viewed_at BIGINT NOT NULL,
      UNIQUE(listing_id, viewer_fingerprint)
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_listing_views_listing ON listing_views(listing_id)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_listing_views_fingerprint ON listing_views(viewer_fingerprint)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_listing_views_category ON listing_views(category)");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_interests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      viewer_fingerprint TEXT NOT NULL,
      viewer_address TEXT,
      category TEXT NOT NULL,
      view_count INTEGER NOT NULL DEFAULT 1,
      click_count INTEGER NOT NULL DEFAULT 0,
      last_viewed_at BIGINT NOT NULL,
      UNIQUE(viewer_fingerprint, category)
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_user_interests_fingerprint ON user_interests(viewer_fingerprint)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_user_interests_category ON user_interests(category)");

  // Ad credits wallet — test credits for sellers
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ad_wallets (
      address TEXT PRIMARY KEY NOT NULL,
      balance NUMERIC(20, 6) NOT NULL DEFAULT 0,
      total_earned NUMERIC(20, 6) NOT NULL DEFAULT 0,
      total_spent NUMERIC(20, 6) NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );
  `);

  // Mock views for testing (admin)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mock_view_jobs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      target_views INTEGER NOT NULL,
      views_created INTEGER NOT NULL DEFAULT 0,
      status TEXT DEFAULT 'running' CHECK (status IN ('running','done','cancelled')),
      created_by TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      finished_at BIGINT
    );
  `);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_mock_view_jobs_listing ON mock_view_jobs(listing_id)");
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
    isPromoted: row.is_promoted === 1 || row.is_promoted === true,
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

// ── Roles ────────────────────────────────────────────────────────────
// Admin role = mediator privileges + moderation powers. Admin address
// must be added manually to the `admins` table via SQL.
async function getRoles(address) {
  const { rows: adminRows } = await pool.query(
    "SELECT 1 FROM admins WHERE address = $1 LIMIT 1", [address]
  );
  const isAdmin = adminRows.length > 0;
  const { rows: mediatorRows } = await pool.query(
    "SELECT 1 FROM mediator_applications WHERE applicant_address = $1 AND status = 'approved' LIMIT 1", [address]
  );
  return { isMediator: mediatorRows.length > 0 || isAdmin, isAdmin };
}

// Require the authenticated user to be an admin
async function requireAdmin(req, res, next) {
  const { rows } = await pool.query(
    "SELECT 1 FROM admins WHERE address = $1 LIMIT 1", [req.auth.address]
  );
  if (rows.length === 0) return res.status(403).json({ error: "Admin access required" });
  next();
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

// Current authenticated user + roles
app.get("/api/auth/me", authenticate, async (req, res) => {
  try {
    const roles = await getRoles(req.auth.address);
    res.json({ address: req.auth.address, ...roles });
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
  const { rows } = await pool.query(`
    SELECT l.*,
      CASE WHEN p.id IS NOT NULL THEN 1 ELSE 0 END as is_promoted
    FROM listings l
    LEFT JOIN promoted_listings p ON p.listing_id = l.id AND p.status = 'active'
      AND (p.expires_at IS NULL OR p.expires_at > $1)
    ORDER BY is_promoted DESC, l.created_at DESC
  `, [Date.now()]);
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

// ── Vote Eligibility Helper ──────────────────────────────────────────
function computeWeight(voterAddress, mode) {
  return pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'confirmed') AS deals,
      COALESCE(AVG(r.rating) FILTER (WHERE status = 'confirmed'), 5.0) AS avg_rating
    FROM sales s
    LEFT JOIN reviews r ON r.seller_address = s.seller_address
    WHERE (s.buyer_address = $1 OR s.seller_address = $1)
  `, [voterAddress]).then(({ rows }) => {
    const { deals, avg_rating } = rows[0];
    if (mode === 'deal_weighted') return { eligible: parseInt(deals) >= 1, weight: parseFloat(deals) };
    if (mode === 'hybrid') return { eligible: parseInt(deals) >= 1, weight: parseFloat(deals) * parseFloat(avg_rating) };
    // peer_review — checked separately via mediator_applications
    return { eligible: false, weight: 0 };
  });
}

// ── Vote Routes ──────────────────────────────────────────────────────
app.post("/api/votes", authenticate, async (req, res) => {
  try {
    const { title, description, purpose, mode, options, startAt, endAt, metadata } = req.body;
    if (!title || !purpose || !mode || !options || !options.length || !endAt) {
      return res.status(400).json({ error: "Missing required fields: title, purpose, mode, options, endAt" });
    }
    const now = Date.now();
    const { rows } = await pool.query(
      `INSERT INTO votes (title, description, purpose, mode, creator_address, start_at, end_at, metadata, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [title, description || "", purpose, mode, req.auth.address, startAt || now, endAt, JSON.stringify(metadata || {}), now]
    );
    const voteId = rows[0].id;
    for (const opt of options) {
      await pool.query(
        "INSERT INTO vote_options (vote_id, label, description, target_address) VALUES ($1,$2,$3,$4)",
        [voteId, opt.label, opt.description || "", opt.targetAddress || null]
      );
    }
    res.json({ id: voteId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/votes", async (req, res) => {
  try {
    const { purpose, mode, status } = req.query;
    let sql = "SELECT * FROM votes WHERE 1=1";
    const params = [];
    if (purpose) { params.push(purpose); sql += ` AND purpose = $${params.length}`; }
    if (mode) { params.push(mode); sql += ` AND mode = $${params.length}`; }
    if (status) { params.push(status); sql += ` AND status = $${params.length}`; }
    sql += " ORDER BY created_at DESC";
    const { rows: votes } = await pool.query(sql, params);
    // Attach options to each vote
    for (const v of votes) {
      const { rows: opts } = await pool.query("SELECT * FROM vote_options WHERE vote_id = $1", [v.id]);
      v.options = opts;
      if (v.status === 'active') {
        const { rows: tally } = await pool.query(
          "SELECT option_id, COUNT(*) as vote_count, SUM(weight) as total_weight FROM votes_cast WHERE vote_id = $1 GROUP BY option_id",
          [v.id]
        );
        v.tally = tally;
        const { rows: count } = await pool.query("SELECT COUNT(*) as total FROM votes_cast WHERE vote_id = $1", [v.id]);
        v.turnout = parseInt(count[0].total);
      }
    }
    res.json(votes);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/votes/:id", async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM votes WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Vote not found" });
    const v = rows[0];
    const { rows: opts } = await pool.query("SELECT * FROM vote_options WHERE vote_id = $1", [v.id]);
    v.options = opts;
    const { rows: tally } = await pool.query(
      "SELECT option_id, COUNT(*) as vote_count, SUM(weight) as total_weight FROM votes_cast WHERE vote_id = $1 GROUP BY option_id",
      [v.id]
    );
    v.tally = tally;
    const { rows: count } = await pool.query("SELECT COUNT(*) as total FROM votes_cast WHERE vote_id = $1", [v.id]);
    v.turnout = parseInt(count[0].total);
    res.json(v);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/votes/:id/cast", authenticate, async (req, res) => {
  try {
    const { optionId, signature } = req.body;
    if (!optionId) return res.status(400).json({ error: "Missing optionId" });
    const voteId = req.params.id;

    const { rows: votes } = await pool.query("SELECT * FROM votes WHERE id = $1 AND status = 'active' AND end_at > $2", [voteId, Date.now()]);
    if (!votes.length) return res.status(400).json({ error: "Vote not found, not active, or ended" });

    const vote = votes[0];

    // Check eligibility & compute weight
    let eligible = false;
    let weight = 0;

    if (vote.mode === 'peer_review') {
      const roles = await getRoles(req.auth.address);
      eligible = roles.isMediator;
      weight = 1;
    } else {
      const result = await computeWeight(req.auth.address, vote.mode);
      eligible = result.eligible;
      weight = result.weight;
    }

    if (!eligible) return res.status(403).json({ error: "Not eligible to vote in this poll" });
    if (weight <= 0) return res.status(403).json({ error: "Zero weight — cannot vote" });

    // Verify option belongs to this vote
    const { rows: opts } = await pool.query("SELECT 1 FROM vote_options WHERE id = $1 AND vote_id = $2", [optionId, voteId]);
    if (!opts.length) return res.status(400).json({ error: "Option does not belong to this vote" });

    // Upsert vote (UNIQUE on vote_id + voter_address)
    await pool.query(
      `INSERT INTO votes_cast (vote_id, option_id, voter_address, weight, signature, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (vote_id, voter_address)
       DO UPDATE SET option_id = $2, weight = $4, signature = $5, created_at = $6`,
      [voteId, optionId, req.auth.address, weight, signature || null, Date.now()]
    );

    res.json({ ok: true, weight });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/votes/:id/close", authenticate, async (req, res) => {
  try {
    const voteId = req.params.id;
    const { rows } = await pool.query("SELECT * FROM votes WHERE id = $1", [voteId]);
    if (!rows.length) return res.status(404).json({ error: "Vote not found" });
    const vote = rows[0];

    // Only creator or admin can close
    if (vote.creator_address !== req.auth.address) {
      return res.status(403).json({ error: "Only the vote creator can close it" });
    }

    // Calculate final tally
    const { rows: tally } = await pool.query(
      "SELECT option_id, COUNT(*) as vote_count, SUM(weight) as total_weight FROM votes_cast WHERE vote_id = $1 GROUP BY option_id ORDER BY total_weight DESC",
      [voteId]
    );
    const { rows: count } = await pool.query("SELECT COUNT(*) as total FROM votes_cast WHERE vote_id = $1", [voteId]);
    const totalWeight = tally.reduce((s, r) => s + parseFloat(r.total_weight || "0"), 0);

    const result = { tally, turnout: parseInt(count[0].total), totalWeight };

    await pool.query(
      "UPDATE votes SET status = 'closed', result = $2 WHERE id = $1",
      [voteId, JSON.stringify(result)]
    );

    // If this was a mediator approval vote and approved, update the application
    if (vote.purpose === 'mediator_approval' && tally.length > 0 && parseFloat(tally[0].total_weight) > 0) {
      const winnerOpt = tally[0];
      const { rows: winLabel } = await pool.query("SELECT label, target_address FROM vote_options WHERE id = $1", [winnerOpt.option_id]);
      if (winLabel.length && winLabel[0].label === 'Approve') {
        // Find and update the mediator application linked to this vote
        await pool.query(
          "UPDATE mediator_applications SET status = 'approved', resolved_at = $2 WHERE vote_id = $1",
          [voteId, Date.now()]
        );
      } else {
        await pool.query(
          "UPDATE mediator_applications SET status = 'rejected', resolved_at = $2 WHERE vote_id = $1",
          [voteId, Date.now()]
        );
      }
    }

    res.json({ ok: true, result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Mediator Application Routes ──────────────────────────────────────
app.post("/api/mediators/apply", authenticate, async (req, res) => {
  try {
    const { name, bio, description, passportImages, bondTxId, bondAmount } = req.body;
    if (!name || !description) {
      return res.status(400).json({ error: "Missing required fields: name, description" });
    }
    // Check if user already has a pending application
    const { rows: existing } = await pool.query(
      "SELECT 1 FROM mediator_applications WHERE applicant_address = $1 AND status IN ('pending','voting') LIMIT 1",
      [req.auth.address]
    );
    if (existing.length) return res.status(400).json({ error: "You already have a pending application" });

    const now = Date.now();
    const { rows } = await pool.query(
      `INSERT INTO mediator_applications (applicant_address, name, bio, description, passport_images, bond_tx_id, bond_amount, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8) RETURNING id`,
      [req.auth.address, name, bio || "", description, JSON.stringify(passportImages || []), bondTxId || null, bondAmount || null, now]
    );
    res.json({ id: rows[0].id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/mediators/applications", async (req, res) => {
  try {
    const { status } = req.query;
    let sql = "SELECT * FROM mediator_applications";
    const params = [];
    if (status) { params.push(status); sql += ` WHERE status = $1`; }
    sql += " ORDER BY created_at DESC";
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/mediators/applications/:id", async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM mediator_applications WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Application not found" });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/mediators/approved", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, applicant_address, name, bio, created_at FROM mediator_applications WHERE status = 'approved' ORDER BY resolved_at DESC"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/mediators/check-eligibility", authenticate, async (req, res) => {
  try {
    const { mode } = req.query;
    if (!mode) return res.status(400).json({ error: "Missing mode query param" });

    if (mode === 'peer_review') {
      const roles = await getRoles(req.auth.address);
      return res.json({ eligible: roles.isMediator, weight: roles.isMediator ? 1 : 0, mode });
    }

    const result = await computeWeight(req.auth.address, mode);
    return res.json({ ...result, mode });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Approve application & start vote (admin / authorized)
app.post("/api/mediators/:id/start-vote", authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM mediator_applications WHERE id = $1 AND status = 'pending'",
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Pending application not found" });
    const app = rows[0];

    const now = Date.now();
    const voteEnd = now + 7 * 24 * 3600000; // 7 days

    // Create a vote
    const { rows: voteRows } = await pool.query(
      `INSERT INTO votes (title, description, purpose, mode, creator_address, start_at, end_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [`Mediator Approval: ${app.name}`, app.description, 'mediator_approval', req.body.mode || 'peer_review', req.auth.address, now, voteEnd, now]
    );
    const voteId = voteRows[0].id;

    // Add approve/reject options
    await pool.query("INSERT INTO vote_options (vote_id, label, description, target_address) VALUES ($1,'Approve','Approve this mediator', $2), ($1,'Reject','Reject this mediator', NULL)",
      [voteId, app.applicant_address]);

    // Link vote to application
    await pool.query("UPDATE mediator_applications SET status = 'voting', vote_id = $2 WHERE id = $1",
      [app.id, voteId]);

    res.json({ id: app.id, voteId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Admin approves a mediator directly, bypassing voting
app.post("/api/mediators/:id/approve", authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM mediator_applications WHERE id = $1", [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Application not found" });
    const app = rows[0];
    if (app.status === 'approved') return res.status(400).json({ error: "Already approved" });

    // Cancel any linked vote (if one was started)
    if (app.vote_id) {
      await pool.query("UPDATE votes SET status = 'cancelled' WHERE id = $1", [app.vote_id]);
    }

    await pool.query(
      "UPDATE mediator_applications SET status = 'approved', vote_id = NULL, resolved_at = $2 WHERE id = $1",
      [app.id, Date.now()]
    );
    res.json({ ok: true, id: app.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Admin rejects a mediator application directly
app.post("/api/mediators/:id/reject", authenticate, requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM mediator_applications WHERE id = $1", [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Application not found" });
    const app = rows[0];
    if (app.status === 'rejected') return res.status(400).json({ error: "Already rejected" });

    if (app.vote_id) {
      await pool.query("UPDATE votes SET status = 'cancelled' WHERE id = $1", [app.vote_id]);
    }

    await pool.query(
      "UPDATE mediator_applications SET status = 'rejected', vote_id = NULL, resolved_at = $2 WHERE id = $1",
      [app.id, Date.now()]
    );
    res.json({ ok: true, id: app.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Ad System — Promoted Listings ───────────────────────────────────

// Get all active promoted listings
app.get("/api/ads/promoted", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.*, l.title, l.description, l.price, l.price_usd, l.seller_address, l.image_url, l.image_cid, l.asset_class, l.jurisdiction, l.accepted_mediators, l.created_at as listing_created_at
       FROM promoted_listings p
       JOIN listings l ON l.id = p.listing_id
       WHERE p.status = 'active' AND (p.expires_at IS NULL OR p.expires_at > $1)
       ORDER BY p.total_spent DESC, p.promoted_at DESC`,
      [Date.now()]
    );
    res.json(rows.map(r => ({
      id: r.id,
      listingId: r.listing_id,
      sellerAddress: r.seller_address,
      budget: parseFloat(r.budget),
      costPerView: parseFloat(r.cost_per_view),
      totalViews: parseInt(r.total_views),
      totalSpent: parseFloat(r.total_spent),
      status: r.status,
      promotedAt: r.promoted_at,
      expiresAt: r.expires_at || undefined,
      listing: {
        id: r.listing_id, title: r.title, description: r.description,
        price: r.price, priceUsd: r.price_usd || undefined,
        sellerAddress: r.seller_address,
        imageUrl: r.image_url || undefined, imageCid: r.image_cid || undefined,
        createdAt: r.listing_created_at, cid: undefined,
        assetClass: r.asset_class || undefined, jurisdiction: r.jurisdiction || undefined,
        plannedSalesVolume: undefined,
        acceptedMediators: r.accepted_mediators || [],
      }
    })));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Promote a listing
app.post("/api/ads/promote", authenticate, async (req, res) => {
  try {
    const { listingId, budget, costPerView, expiresInDays } = req.body;
    if (!listingId) return res.status(400).json({ error: "Missing listingId" });

    // Verify listing exists and belongs to user
    const { rows: listingRows } = await pool.query(
      "SELECT seller_address FROM listings WHERE id = $1", [listingId]
    );
    if (listingRows.length === 0) return res.status(404).json({ error: "Listing not found" });
    if (listingRows[0].seller_address !== req.auth.address) {
      return res.status(403).json({ error: "Only the listing owner can promote it" });
    }

    // Check if already promoted
    const { rows: existing } = await pool.query(
      "SELECT id FROM promoted_listings WHERE listing_id = $1 AND status = 'active'", [listingId]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: "Listing is already promoted" });
    }

    // Check ad wallet balance
    const budgetNum = parseFloat(budget || 100);
    const { rows: wallet } = await pool.query(
      "SELECT balance FROM ad_wallets WHERE address = $1", [req.auth.address]
    );
    const walletBalance = wallet.length > 0 ? parseFloat(wallet[0].balance) : 0;

    if (walletBalance < budgetNum) {
      return res.status(402).json({
        error: "insufficient_credits",
        message: `Not enough ad credits. You have ${walletBalance} USE credits, need ${budgetNum}. Get free test credits at /ads.`,
        balance: walletBalance,
        required: budgetNum,
      });
    }

    // Deduct from wallet
    await pool.query(
      "UPDATE ad_wallets SET balance = balance - $2, total_spent = total_spent + $2, updated_at = $3 WHERE address = $1",
      [req.auth.address, budgetNum, Date.now()]
    );

    const now = Date.now();
    const expiresAt = expiresInDays ? now + expiresInDays * 86400000 : null;

    const { rows } = await pool.query(
      `INSERT INTO promoted_listings (listing_id, seller_address, budget, cost_per_view, promoted_at, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [listingId, req.auth.address, budgetNum, costPerView || 0.01, now, expiresAt, now]
    );

    res.json({ id: rows[0].id, expiresAt, balance: walletBalance - budgetNum });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Update a promotion (pause/resume, adjust budget)
app.put("/api/ads/promote/:id", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, budget, costPerView } = req.body;

    const { rows: existing } = await pool.query(
      "SELECT seller_address FROM promoted_listings WHERE id = $1", [id]
    );
    if (existing.length === 0) return res.status(404).json({ error: "Promotion not found" });
    if (existing[0].seller_address !== req.auth.address) {
      return res.status(403).json({ error: "Not your promotion" });
    }

    const updates = [];
    const values = [];
    let idx = 1;
    if (status) { updates.push(`status = $${idx++}`); values.push(status); }
    if (budget !== undefined) { updates.push(`budget = $${idx++}`); values.push(budget); }
    if (costPerView !== undefined) { updates.push(`cost_per_view = $${idx++}`); values.push(costPerView); }
    if (updates.length === 0) return res.status(400).json({ error: "No updates provided" });

    values.push(id);
    await pool.query(`UPDATE promoted_listings SET ${updates.join(", ")} WHERE id = $${idx}`, values);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Cancel a promotion
app.delete("/api/ads/promote/:id", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows: existing } = await pool.query(
      "SELECT seller_address FROM promoted_listings WHERE id = $1", [id]
    );
    if (existing.length === 0) return res.status(404).json({ error: "Promotion not found" });
    if (existing[0].seller_address !== req.auth.address) {
      return res.status(403).json({ error: "Not your promotion" });
    }
    await pool.query("UPDATE promoted_listings SET status = 'cancelled' WHERE id = $1", [id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Seller's ad dashboard — all their promotions + stats
app.get("/api/ads/dashboard", authenticate, async (req, res) => {
  try {
    const { rows: promotions } = await pool.query(
      `SELECT p.*, l.title, l.image_url, l.price, l.asset_class
       FROM promoted_listings p
       JOIN listings l ON l.id = p.listing_id
       WHERE p.seller_address = $1
       ORDER BY p.created_at DESC`,
      [req.auth.address]
    );

    // Get per-promotion view stats
    const dashboard = await Promise.all(promotions.map(async (p) => {
      const { rows: viewStats } = await pool.query(
        `SELECT COUNT(*) as unique_views,
                COUNT(CASE WHEN viewed_at > $1 THEN 1 END) as recent_views
         FROM listing_views WHERE listing_id = $2`,
        [Date.now() - 7 * 86400000, p.listing_id]
      );
      return {
        id: p.id,
        listingId: p.listing_id,
        title: p.title,
        imageUrl: p.image_url,
        price: p.price,
        assetClass: p.asset_class,
        budget: parseFloat(p.budget),
        costPerView: parseFloat(p.cost_per_view),
        totalViews: parseInt(p.total_views),
        totalSpent: parseFloat(p.total_spent),
        status: p.status,
        promotedAt: p.promoted_at,
        expiresAt: p.expires_at || undefined,
        uniqueViews: parseInt(viewStats[0].unique_views),
        recentViews: parseInt(viewStats[0].recent_views),
      };
    }));

    // Overall stats
    const { rows: totalStats } = await pool.query(
      `SELECT COUNT(*) as total_promotions,
              SUM(total_views) as total_views,
              SUM(total_spent) as total_spent
       FROM promoted_listings WHERE seller_address = $1`,
      [req.auth.address]
    );

    res.json({
      promotions: dashboard,
      stats: {
        totalPromotions: parseInt(totalStats[0].total_promotions),
        totalViews: parseInt(totalStats[0].total_views || 0),
        totalSpent: parseFloat(totalStats[0].total_spent || 0),
      }
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Per-listing ad stats (seller only)
app.get("/api/ads/stats/:listingId", authenticate, async (req, res) => {
  try {
    const { listingId } = req.params;

    const { rows: listing } = await pool.query(
      "SELECT seller_address FROM listings WHERE id = $1", [listingId]
    );
    if (listing.length === 0) return res.status(404).json({ error: "Listing not found" });
    if (listing[0].seller_address !== req.auth.address) {
      return res.status(403).json({ error: "Not your listing" });
    }

    // Unique views over time (last 30 days, grouped by day)
    const { rows: viewsByDay } = await pool.query(
      `SELECT (viewed_at / 86400000) as day, COUNT(DISTINCT viewer_fingerprint) as unique_views
       FROM listing_views
       WHERE listing_id = $1 AND viewed_at > $2
       GROUP BY day ORDER BY day`,
      [listingId, Date.now() - 30 * 86400000]
    );

    // Top categories viewed with this listing
    const { rows: topCategories } = await pool.query(
      `SELECT category, COUNT(*) as views
       FROM listing_views
       WHERE listing_id = $1 AND category IS NOT NULL
       GROUP BY category ORDER BY views DESC LIMIT 10`,
      [listingId]
    );

    // Total unique views
    const { rows: totalUnique } = await pool.query(
      `SELECT COUNT(DISTINCT viewer_fingerprint) as total
       FROM listing_views WHERE listing_id = $1`,
      [listingId]
    );

    res.json({
      totalUniqueViews: parseInt(totalUnique[0].total),
      viewsByDay: viewsByDay.map(r => ({ day: r.day, views: parseInt(r.unique_views) })),
      topCategories,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── View Tracking ───────────────────────────────────────────────────

// Record a listing view (deduplicated by listing_id + fingerprint)
app.post("/api/ads/views", async (req, res) => {
  try {
    const { listingId, fingerprint, category } = req.body;
    if (!listingId || !fingerprint) return res.status(400).json({ error: "Missing listingId or fingerprint" });

    const now = Date.now();

    // Upsert: only insert if this fingerprint hasn't viewed this listing before
    const { rowCount } = await pool.query(
      `INSERT INTO listing_views (listing_id, viewer_fingerprint, category, viewed_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (listing_id, viewer_fingerprint) DO NOTHING`,
      [listingId, fingerprint, category || null, now]
    );

    // If a new view was inserted, increment the promoted listing view counter
    if (rowCount > 0) {
      await pool.query(
        `UPDATE promoted_listings
         SET total_views = total_views + 1,
             total_spent = total_spent + cost_per_view
         WHERE listing_id = $1 AND status = 'active' AND (budget - total_spent) >= cost_per_view`,
        [listingId]
      );
    }

    // Track user interest in category
    if (category) {
      await pool.query(
        `INSERT INTO user_interests (viewer_fingerprint, category, view_count, last_viewed_at)
         VALUES ($1, $2, 1, $3)
         ON CONFLICT (viewer_fingerprint, category)
         DO UPDATE SET view_count = user_interests.view_count + 1, last_viewed_at = $3`,
        [fingerprint, category, now]
      );
    }

    res.json({ ok: true, newView: rowCount > 0 });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Record a listing click (interest signal)
app.post("/api/ads/clicks", async (req, res) => {
  try {
    const { listingId, fingerprint, category } = req.body;
    if (!listingId || !fingerprint) return res.status(400).json({ error: "Missing listingId or fingerprint" });

    if (category) {
      await pool.query(
        `INSERT INTO user_interests (viewer_fingerprint, category, click_count, last_viewed_at)
         VALUES ($1, $2, 1, $3)
         ON CONFLICT (viewer_fingerprint, category)
         DO UPDATE SET click_count = user_interests.click_count + 1, last_viewed_at = $3`,
        [fingerprint, category, Date.now()]
      );
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Admin: Targeting Stats ──────────────────────────────────────────

// Get user interest stats (admin only)
app.get("/api/ads/interests/stats", authenticate, requireAdmin, async (req, res) => {
  try {
    // Top categories by total views
    const { rows: topCategories } = await pool.query(
      `SELECT category, SUM(view_count) as total_views, SUM(click_count) as total_clicks,
              COUNT(DISTINCT viewer_fingerprint) as unique_users
       FROM user_interests
       GROUP BY category ORDER BY total_views DESC`
    );

    // Top users by interest diversity
    const { rows: topUsers } = await pool.query(
      `SELECT viewer_fingerprint, viewer_address,
              COUNT(DISTINCT category) as categories_explored,
              SUM(view_count) as total_views,
              SUM(click_count) as total_clicks
       FROM user_interests
       GROUP BY viewer_fingerprint, viewer_address
       ORDER BY categories_explored DESC LIMIT 50`
    );

    // Total views across all listings
    const { rows: totalViews } = await pool.query(
      `SELECT COUNT(DISTINCT viewer_fingerprint) as unique_viewers,
              COUNT(*) as total_views
       FROM listing_views`
    );

    // View distribution by category (from listing_views)
    const { rows: viewDistribution } = await pool.query(
      `SELECT category, COUNT(*) as views
       FROM listing_views
       WHERE category IS NOT NULL
       GROUP BY category ORDER BY views DESC`
    );

    res.json({
      topCategories,
      topUsers,
      totalViews: totalViews[0],
      viewDistribution,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Ad Credits Wallet ──────────────────────────────────────────────

// Get ad wallet balance
app.get("/api/ads/wallet", authenticate, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT balance, total_earned, total_spent FROM ad_wallets WHERE address = $1",
      [req.auth.address]
    );
    if (rows.length === 0) {
      return res.json({ balance: 0, totalEarned: 0, totalSpent: 0 });
    }
    res.json({
      balance: parseFloat(rows[0].balance),
      totalEarned: parseFloat(rows[0].total_earned),
      totalSpent: parseFloat(rows[0].total_spent),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── Mock Views (Testing Tool) ────────────────────────────────────

// Start mock views for a listing (generates X unique fake views)
app.post("/api/ads/mock-views", authenticate, async (req, res) => {
  try {
    const { listingId, count } = req.body;
    if (!listingId || !count) return res.status(400).json({ error: "Missing listingId or count" });
    if (count < 1 || count > 500) return res.status(400).json({ error: "Count must be 1-500" });

    // Verify ownership
    const { rows: listing } = await pool.query(
      "SELECT seller_address, asset_class FROM listings WHERE id = $1", [listingId]
    );
    if (listing.length === 0) return res.status(404).json({ error: "Listing not found" });
    if (listing[0].seller_address !== req.auth.address) {
      return res.status(403).json({ error: "Not your listing" });
    }

    const assetClass = listing[0].asset_class;
    const now = Date.now();
    let inserted = 0;

    // Generate unique fingerprints and insert views
    const values = [];
    const params = [];
    let idx = 1;
    for (let i = 0; i < count; i++) {
      const fp = `mock_${listingId}_${i}_${now}`;
      const ts = now - Math.floor(Math.random() * 604800000); // random time in last 7 days
      values.push(`($${idx}, $${idx + 1}, $${idx + 2}, $${idx + 3})`);
      params.push(listingId, fp, assetClass, ts);
      idx += 4;

      // Also add user interest
      if (assetClass) {
        await pool.query(
          `INSERT INTO user_interests (viewer_fingerprint, category, view_count, last_viewed_at)
           VALUES ($1, $2, 1, $3)
           ON CONFLICT (viewer_fingerprint, category)
           DO UPDATE SET view_count = user_interests.view_count + 1, last_viewed_at = $3`,
          [fp, assetClass, now]
        ).catch(() => {});
      }
    }

    // Batch insert views (ignore conflicts)
    if (values.length > 0) {
      const { rowCount } = await pool.query(
        `INSERT INTO listing_views (listing_id, viewer_fingerprint, category, viewed_at)
         VALUES ${values.join(", ")}
         ON CONFLICT (listing_id, viewer_fingerprint) DO NOTHING`,
        params
      );
      inserted = rowCount || 0;

      // If listing is promoted, update counter
      await pool.query(
        `UPDATE promoted_listings
         SET total_views = total_views + $2,
             total_spent = total_spent + (cost_per_view * $2)
         WHERE listing_id = $1 AND status = 'active'`,
        [listingId, inserted]
      );
    }

    // Log the job
    await pool.query(
      "INSERT INTO mock_view_jobs (listing_id, target_views, views_created, status, created_by, created_at, finished_at) VALUES ($1, $2, $3, 'done', $4, $5, $5)",
      [listingId, count, inserted, req.auth.address, now]
    );

    res.json({ success: true, requested: count, inserted });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── ErgoPay (EIP-0020) ──────────────────────────────────────────────

// ── ErgoPay Auth ──────────────────────────────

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
