# Mahadex Architecture

## 1. Overview

Multi-chain RWA marketplace with mobile wallet support (ErgoPay + WalletConnect for EVM).

Networks (mainnet-only):
- **Ergo** — payment in USE via Nautilus (desktop) or ErgoPay (mobile)
- **BNB Smart Chain** — payment in USDT via Trust Wallet / WalletConnect
- **Polygon** — payment in USDC via Trust Wallet / WalletConnect

```
Frontend (React + Zustand + Tailwind + Vite)
  ├── Ergo (Nautilus)     ─── USE payment, ErgoPay mobile, EIP-44 auth
  ├── EVM (Trust Wallet)  ─── USDT/USDC payment, personal_sign auth
  └── Server (Express + PostgreSQL)
       ├── Auth: Ergo (ergo-lib-wasm + blake2b) + EVM (ethers.verifyMessage)
       ├── CRUD: Listings / Sales / Messages / Reviews
       ├── ErgoPay (EIP-0020): QR + callback for mobile wallets
       ├── Payment verification: Ergo Explorer proxy + BSC/Polygon RPC watcher
       ├── Ergo Explorer proxy: /api/ergo/transactions, /api/ergo/balance
       └── Price oracle: GET /api/use-price (1 USE ≈ 1 USD, placeholder)
```

Prices are in USE (3 decimals, 1 USE ≈ 1 USD).

---

## 2. Blockchains & Tokens

| Chain | Wallet | Token | Status |
|-------|--------|-------|--------|
| **Ergo** | Nautilus (ext) / ErgoPay (mobile) | USE | ✅ Working |
| **BNB Smart Chain** | Trust Wallet / WalletConnect | USDT (BEP-20) | ✅ Working |
| **Polygon** | Trust Wallet / WalletConnect | USDC (PoS) | ✅ Working |

### 2.1 USE Token (Ergo)

- Token ID (mainnet): `a55b8735ed1a99e46c2c89f8994aacdf4b1109bdcf682f1e5b34479c6e392669`
- Decimals: 3
- USE balance displayed in header (parseInt(balance) / 1e3)

### 2.2 USDT on BSC

- Mainnet: `0x55d398326f99059fF775485246999027B3197955`
- Testnet: `0x7ef95a0FEE0Dd31b22626fA2e10Ee6A223F8a684`

### 2.3 USDC on Polygon

- Mainnet: `0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359`
- Testnet (Amoy): `0x41e94Eb019C0762f529Bf6Fc2fE091d9c2cD7b0C`

---

## 3. Authentication

### 3.1 Ergo (Nautilus + ErgoPay)

```
Desktop (Nautilus extension):
  POST /api/auth/challenge → { challenge }
  → window.ergo.sign_data(address, challenge)
  → POST /api/auth/verify { address, signature }
  → JWT { address, chain: "ergo", jti }

Mobile (ErgoPay / EIP-0020):
  POST /api/ergopay/challenge → { requestId, ergopayUrl, qrContent }
  → QR code → mobile wallet scans
  → GET /api/ergopay/auth/:requestId → ErgoPayResponse { signMessage }
  → Wallet signs, redirects to callback
  → GET /api/ergopay/auth/status/:requestId (polling) → JWT
```

Verification: `ergo-lib-wasm-nodejs` + blake2b256 (EIP-44).
Callback: `/api/ergopay/callback?requestId=...&address=...&signature=...`

### 3.2 EVM (Trust Wallet / MetaMask)

```
POST /api/auth/evm-challenge → { challenge }
  → provider.request({ method: "personal_sign", params: [challenge, account] })
  → POST /api/auth/evm-verify { address, signature }
  → JWT { address, chain: "evm", jti }
```

Verification: `ethers.verifyMessage(challenge, signature)`.

### 3.3 JWT & Sessions

- Payload: `{ address, chain, jti }`
- TTL: 24h (configurable `JWT_EXPIRES_IN`)
- Server validates each session against `active_sessions` table
- `POST /api/auth/logout` deletes session from DB
- Expired challenges and sessions cleaned every 10 minutes

---

## 4. Payment Flow

### 4.1 USE (Ergo) via Nautilus

```
Buyer → Nautilus → createEscrowTransaction():
   1. Gets UTXOs from wallet
   2. Builds escrow-buyer box with correct registers (R4-R9)
   3. Signs via Nautilus
   4. Submits to Ergo mempool
→ sale created with "pending" status
→ Seller confirms (delayed signing) → status "confirmed"
```

### 4.2 USE (Ergo) via ErgoPay (Mobile)

```
Buyer → PaymentSelector → POST /api/ergopay/build-escrow
  → Server:
     1. Fetches UTXOs via Ergo Explorer API
     2. Builds unsigned escrow tx via ergo-lib-wasm
     3. Creates ReducedTransaction, returns ergopayUrl
  → QR code → mobile wallet
  → Wallet signs and submits tx
  → Callback → status "submitted"
  → Frontend polling → onEscrowCreated()
```

### 4.3 USDT (BSC) / USDC (Polygon)

```
Buyer → Trust Wallet → eth_sendTransaction with calldata transfer()
  → Server:
     1. Registers payment in DB
     2. Payment watcher (services/payment-watcher.js) every 30s
        checks tx on BSC/Polygon RPC
     3. After 6 confirmations → status "confirmed", sale → "confirmed"
```

### 4.4 Delayed Signing (Seller Confirm)

```
Seller → PaymentSelector → createDelayedSigningJob():
   1. Saves job in IndexedDB
   2. 24h timer (checks every 30s)
   3. Seller clicks "Confirm" → status "confirmed"
   4. If timer expired → status "refunded"
```

---

## 5. Backend (Express + PostgreSQL)

### 5.1 Server Endpoints

```
Auth:
  POST   /api/auth/challenge          — Ergo challenge
  POST   /api/auth/verify             — Ergo verify + JWT
  POST   /api/auth/logout             — Revoke session
  POST   /api/auth/evm-challenge      — EVM challenge
  POST   /api/auth/evm-verify         — EVM verify + JWT

ErgoPay (EIP-0020):
  POST   /api/ergopay/challenge       — Create auth challenge for ErgoPay
  GET    /api/ergopay/auth/:id        — ErgoPayResponse for auth
  GET    /api/ergopay/auth/status/:id — Poll auth status
  POST   /api/ergopay/build-escrow    — Build unsigned tx for ErgoPay
  GET    /api/ergopay/pay/:id         — ErgoPayResponse for payment
  GET    /api/ergopay/pay/status/:id  — Poll payment status
  ALL    /api/ergopay/callback        — Callback from mobile wallet
  GET    /ergopay-callback            — Status page

CRUD:
  GET    /api/listings                — All listings
  GET    /api/listings/:id            — Single listing
  POST   /api/listings                — Create listing (auth)
  GET    /api/sales                   — All sales
  GET    /api/sales/:id               — Single sale
  POST   /api/sales                   — Create sale (auth)
  PUT    /api/sales/:id               — Update sale (auth)
  GET    /api/messages/:saleId        — Sale messages
  POST   /api/messages                — Send message (auth)
  GET    /api/reviews/:sellerAddress  — Seller reviews
  POST   /api/reviews                 — Submit review (auth)

Payments:
  POST   /api/payments                — Register payment (auth)
  GET    /api/payments/:saleId        — Sale payments

Ergo Explorer Proxy:
  GET    /api/ergo/transactions/:address  — Address transactions
  GET    /api/ergo/balance/:address       — Address balance

Other:
  GET    /api/health                  — Health check
  GET    /api/use-price               — USE/USD oracle (placeholder)
```

### 5.2 Payment Watcher

- `server/services/payment-watcher.js`
- Every 30s checks pending payments on BSC/Polygon
- Verifies ERC-20 Transfer events via ethers.js
- Requires 6 confirmations
- Updates payments and sales status

### 5.3 PostgreSQL Database

**Tables:**
- `listings` — listings (title, description, price, seller, image, asset class, jurisdiction, mediators, price_usd)
- `sales` — sales (buyer, seller, mediator, price, status, tx_id, escrow/reserve box ids, timestamps)
- `messages` — chat messages (sale, sender, text)
- `reviews` — reviews (listing, sale, seller, reviewer, rating, text)
- `auth_challenges` — auth nonces (address, challenge, expires)
- `active_sessions` — active JWT sessions (jti, address, expires)
- `payments` — multi-chain payments (chain, token, amount, addresses, tx_hash, status)
- `ergopay_requests` — ErgoPay requests (type, address, challenge, reduced_tx, status, signature, token)

**Infrastructure:**
- PostgreSQL 16 + Patroni (HA cluster) + pgBouncer (port 6432)
- Read replicas via pgBouncer read-only port 6433

---

## 6. Frontend

### 6.1 State Management (Zustand + persist)

| Store | Key fields | Persistence |
|-------|-----------|-------------|
| `walletStore` | connected, address, balance, useBalance, network (mainnet) | mahadex-wallet |
| `evmWalletStore` | connected, address, chainId, chain, balances | mahadex-evm-wallet |
| `authStore` | token, address, chain (ergo/evm) | mahadex-auth |
| `appStore` | listings[], sales[] | mahadex-data |

### 6.2 Services

| File | Purpose |
|------|---------|
| `api.ts` | HTTP client for REST API (with auth headers) |
| `auth.ts` | Auth API (challenge/verify for Ergo and EVM) |
| `ergo.ts` | Ergo transaction building (escrow, claim, confirm, refund, dispute, NFT minting) |
| `ergoChain.ts` | Ergo Explorer proxy client (transactions, balances) |
| `delayedSigning.ts` | Delayed signing manager (IndexedDB, 24h timer) |
| `fiatOnRamp.ts` | Fiat on-ramp (Banxa, Volt) |
| `pinata.ts` | Image upload to IPFS via Pinata |

### 6.3 Pages & Routes

| Route | Component | Functionality |
|-------|-----------|---------------|
| `/` | Home | Hero, stats, listing grid, PaymentSelector |
| `/create` | CreateListing | Listing creation form, image upload |
| `/listing/:id` | ListingPage | Detail view, purchase, reviews |
| `/sales` | Sales | Sales management (seller/buyer tabs, delayed signing) |
| `/profile` | Profile | 3 tabs: Transactions / Sales / Purchases |

### 6.4 Components

| Component | Purpose |
|-----------|---------|
| `Header` | Navigation, connect modal (Nautilus/ErgoPay/TW), USE balance, 10 languages |
| `ListingCard` | Listing card (image, title, price, seller) |
| `PaymentSelector` | Payment method selector (USE/Nautilus, ErgoPay/Mobile, USDT/BSC, USDC/Polygon) |
| `ErgoPayModal` | QR code + polling for ErgoPay auth/payment |
| `FiatModal` | Fiat payment (Banxa, Volt) — legacy |
| `ChatBox` | Buyer/seller chat within a sale |
| `ReviewsSection` | Seller reviews (view + form) |
| `ErrorBoundary` | React error boundary |

---

## 7. Contracts (ErgoScript)

### 7.1 Escrow Contract (3-state)

```
R4: seller_pk  (SigmaProp)
R5: buyer_pk   (SigmaProp)
R6: mediator_pk (SigmaProp)
R7: state      (Int: 0=Active, 1=Claimed, 2=Disputed)
R8: deadline   (Int: claim_by block)
R9: inspection (Int: inspection_window blocks)

States:
  Active ──seller claims──→ Claimed ──buyer confirms──→ Confirmed
    │                          │
    ├──buyer refund────────────┤
    │                          └──inspection timeout──→ Timed Release
    └──dispute─────────────────→ Disputed ──mediator──→ Resolved
```

### 7.2 Reserve Contract

- Holds 10% of planned sales volume from seller
- Fee total deducted from reserve on any completed deal
- On dispute — requires mediator signature

### 7.3 Fee Architecture

```
fee_total = price × feeBp / 10000        (feeBp = 50 = 0.5%)
fee_mediator = fee_total × mediatorFeeBp / 10000   (mediatorFeeBp = 5000 = 50%)
fee_platform = fee_total − fee_mediator
```

---

## 8. Differences from `ergo-marketplace-main/`

The `ergo-marketplace-main/` directory contains the original reference marketplace (docs: DESIGN.md, VISION.md, README.md). Mahadex is a fork with substantial changes:

| Aspect | ergo-marketplace-main | Mahadex |
|--------|----------------------|---------|
| **Price** | ERG | USE (1 USE ≈ 1 USD) |
| **Network** | Testnet + Mainnet | Mainnet-only |
| **EVM** | ❌ | ✅ BSC (USDT) + Polygon (USDC) |
| **Mobile** | ❌ | ✅ ErgoPay (EIP-0020) + WalletConnect |
| **Auth** | Nautilus only | Nautilus + ErgoPay + EVM (personal_sign) |
| **Profile** | ❌ | ✅ 3-tab profile with transactions |
| **Database** | JSON files | PostgreSQL + Patroni + pgBouncer |
| **Fiat** | ❌ | ✅ Banxa + Volt on-ramp |
| **Chat** | ❌ | ✅ Buyer/seller messaging |
| **Reviews** | ❌ | ✅ Rating 1-5 + text |
| **NFT Receipt** | ❌ | ✅ Mint on successful deal |
| **Delayed signing** | ❌ | ✅ IndexedDB 24h timer |
| **JWT sessions** | ❌ | ✅ Server-side session management |
| **Explorer proxy** | ❌ | ✅ CORS-free Ergo API proxy |
| **USE balance** | ERG only | ✅ USE token + ERG balance |
| **Locales** | en only | 10 languages (i18next) |
| **Contracts** | Simple escrow | 3-state escrow + reserve contract |

---

## 9. Implementation Checklist

### Backend (Express + PostgreSQL)
- [x] Core: /api/listings CRUD, /api/sales CRUD, /api/messages, /api/reviews
- [x] Auth: Ergo (EIP-44 challenge/verify) + EVM (personal_sign)
- [x] Server-side JWT sessions with active_sessions table
- [x] ErgoPay: challenge auth flow (POST /api/ergopay/challenge, polling status)
- [x] ErgoPay: build-escrow + payment flow (POST /api/ergopay/build-escrow, polling status)
- [x] ErgoPay: callback handler for mobile wallet redirects
- [x] Ergo Explorer proxy (/api/ergo/transactions, /api/ergo/balance)
- [x] Payment registration (/api/payments)
- [x] Price oracle placeholder (/api/use-price)
- [ ] Payment watcher (BSC/Polygon tx monitoring)
- [ ] WalletConnect relay for EVM mobile

### Frontend (React + Zustand)
- [x] Wallet connection: Nautilus (Ergo), Trust Wallet (EVM)
- [x] ErgoPay connection via QR code modal + auto-polling
- [x] Multi-language (10 languages with i18next)
- [x] USE balance display in header
- [x] Profile page (Transactions/Sales/Purchases tabs)
- [x] Network mainnet-only (no selector)
- [x] PaymentSelector (USE/Nautilus, ErgoPay/Mobile, USDT/BSC, USDC/Polygon)
- [x] ErgoPay payment via QR + callback
- [x] Listing creation with image upload (Pinata IPFS)
- [x] Sales management with delayed signing
- [x] Chat buyer/seller
- [x] Reviews with rating 1-5
- [x] Error boundary

### Blockchain
- [x] USE token integration (mainnet ID, 3 decimals)
- [x] Ergo escrow transaction building (3-state: active, claimed, disputed)
- [x] Delayed signing flow (IndexedDB 24h timer)
- [x] EVM chain detection + token balance (BSC USDT, Polygon USDC)
- [ ] WalletConnect integration for EVM mobile
- [ ] Reserve contract deployment
- [ ] NFT receipt minting on successful sale

### Infrastructure
- [x] PostgreSQL + Patroni + pgBouncer (HA cluster)
- [x] Server deployed at 144.31.233.57:4000
- [x] Health check endpoint
- [ ] SSH/SCP deployment workflow
- [ ] CI/CD pipeline
- [ ] Let's Encrypt SSL
