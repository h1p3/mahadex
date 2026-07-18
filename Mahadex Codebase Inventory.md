# Mahadex Codebase Inventory

## 1. Zustand Stores (`src/store/`)

| Store File | Store Hook | What It Stores | Persistence |
|---|---|---|---|
| `appStore.ts` | `useAppStore` | `listings: Listing[]`, `sales: Sale[]` + CRUD actions (`addListing`, `removeListing`, `updateListing`, `addSale`, `updateSale`, `loadListings`, `loadSales`). `addSale`/`updateSale` also call the API directly. | `name: "mahadex-data"` (full state persisted) |
| `walletStore.ts` | `useWalletStore` | `connected`, `address`, `balance` (ERG), `useBalance` (USE token), `network` (mainnet/testnet), `connecting`. Connects/disconnects Nautilus wallet, polls balances every 30s. | `name: "mahadex-wallet"`, `partialize: address, connected, network` only |
| `evmWalletStore.ts` | `useEvmWalletStore` | `connected`, `address` (0x...), `chainId`, `chain` ("bsc" or "polygon"), `balances` (per token address), `connecting`. Connects via `window.ethereum` (Trust Wallet / MetaMask), reads ERC-20 balances via viem. | `name: "mahadex-evm-wallet"`, `partialize: address, connected, chain, chainId` only |
| `authStore.ts` | `useAuthStore` | `token` (JWT), `address`, `chain` ("ergo" or "evm"), `authenticating`. Handles sign-in via Ergo (Nautilus `sign_data`) or EVM (`personal_sign`). Checks JWT expiry on rehydrate. | `name: "mahadex-auth"`, `partialize: token, address, chain`. Custom merge skips expired tokens; `onRehydrateStorage` clears expired. |
| `index.ts` | (re-exports) | Re-exports `useWalletStore`, `useEvmWalletStore`, `useAppStore` (does **NOT** re-export `useAuthStore`). | N/A |

---

## 2. Services (`src/services/`)

| File | Purpose |
|---|---|
| `api.ts` | Central HTTP client for the backend REST API. Wraps `fetch` with auth headers from `authStore`. Exports: `checkHealth`, `addListing`, `getListing`, `getListings`, `getSales`, `addSale`, `updateSale`, `getMessages`, `addMessage`, `getReviews`, `addReview`. |
| `auth.ts` | Auth-specific API calls: `requestChallenge` (Ergo), `verifySignature` (Ergo EIP-44), `evmRequestChallenge`, `signWithEvm` (`personal_sign`), `evmVerifySignature`. |
| `ergo.ts` | Core Ergo blockchain transaction builder. Creates reserve boxes, escrow transactions, claim/confirm/refund/dispute flows, fee deductions, and NFT minting (receipt) — all via Nautilus wallet (`window.ergo`). |
| `ergoChain.ts` | Ergo Explorer proxy client. Fetches `fetchLastTransactions` and `fetchTokenBalances` for an address via the server-side `/api/ergo/...` proxy endpoints. |
| `pinata.ts` | IPFS image upload via Pinata API. `uploadImageToIPFS` (validates type/size, pins file), `pinJSONToIPFS`, `isPinataConfigured`. Uses `VITE_PINATA_API_KEY` / `VITE_PINATA_SECRET_KEY`. |
| `fiatOnRamp.ts` | Fiat on-ramp integration. `generateBanxaWidgetUrl` (Banxa buy widget), `initVoltWidget` (Volt bank transfer widget), `getBanxaQuote` (price quote). Uses `VITE_BANXA_API_KEY` / `VITE_VOLT_API_KEY`. |
| `delayedSigning.ts` | 24-hour delayed signing job manager for seller confirmation. Persists jobs to IndexedDB (`mahadex-signing`), polls expiration every 30s, dispatches `signing-expired` CustomEvent. Exports: `createDelayedSigningJob`, `confirmSale`, `restoreJobs`, `getPendingJobs`, `getTimeRemaining`, `onSigningExpired`, `stopAllChecks`. |

**Server-side service:** `server/services/payment-watcher.js` — polls pending EVM payments every 30s, verifies ERC-20 Transfer events (USDT on BSC, USDC on Polygon) via `ethers.JsonRpcProvider`, marks payments/sales as confirmed after 6 confirmations.

---

## 3. Pages (`src/pages/`)

| File | Route/Component | Main Functionality |
|---|---|---|
| `Home.tsx` | `/` (default) | Landing page with hero section, stats (listings count, volume, confirmed sales), feature cards (zero fees, escrow, NFT receipt). Fetches remote listings/sales from API on mount and merges into local store. Renders `ListingCard` grid; opens `PaymentSelector` on buy. Shows API health status indicator. |
| `CreateListing.tsx` | `/create` | Listing creation form. Fields: title, description, price (USE), asset class (select), jurisdiction. Image upload (IPFS via Pinata if configured, else URL input). Sanitizes with DOMPurify. POSTs to API, adds to local store, navigates to listing detail. |
| `ListingPage.tsx` | `/listing/:id` | Single listing detail view. Fetches listing by ID (from store or API). Shows image, price, description, seller address, jurisdiction, asset class. "Buy" button opens `PaymentSelector`. Shows `ReviewsSection` for the seller. |
| `Sales.tsx` | `/sales` (or linked from profile) | Dashboard of user's sales, tabbed by seller/buyer role. Shows `SaleCard` with status badges, countdown timer for pending seller confirmations, chat button. Integrates `delayedSigning` for 24h confirmation window. Shows `ReviewsSection` for confirmed sales. |
| `Profile.tsx` | `/profile` | User profile page. Tabs: transactions (last N from Ergo Explorer), sales (as seller), purchases (as buyer). Shows token balances, recent on-chain transactions. Reuses `SaleCard` and `StatusBadge` from Sales. |

---

## 4. Components (`src/components/`)

| File | Component(s) | Props / Use |
|---|---|---|
| `Header.tsx` | `Header` | No props (reads stores directly). Top navigation bar. Logo, nav links (Explore, Create Listing, Sales), language selector (10 languages), USE balance badge, wallet connect buttons (Nautilus, ErgoPay QR, Trust Wallet/EVM). Handles auto-auth on wallet connect. Mobile hamburger menu with responsive nav. |
| `ListingCard.tsx` | `ListingCard` | Props: `listing: Listing`, `onBuy: (listing) => void`, `onView?: (listing) => void`. Card component showing image, title, description, price (USE), seller avatar/address, asset class badge. "Buy" button (if wallet connected and not seller) or "Connect to purchase" / "Your listing" states. |
| `PaymentSelector.tsx` | `PaymentSelector` | Props: `listing: Listing`, `onClose: () => void`, `onEscrowCreated: (txId, saleId) => void`. Multi-step payment modal. Options: USE via Nautilus (ergo escrow), ErgoPay mobile QR, USDT on BSC, USDC on Polygon. Shows processing/success/error states. For EVM, calls `eth_sendTransaction` directly. For ErgoPay, calls `/api/ergopay/build-escrow`. |
| `ErgoPayModal.tsx` | `ErgoPayModal` | Props: `type: "auth" \| "pay"`, `requestId: string`, `qrContent: string`, `ergopayUrl: string`, `onSuccess: (result) => void`, `onClose: () => void`. Renders QR code (via `qrcode` lib), polls status endpoint every 2s (up to 6 min). Shows pending/ready/submitted/expired/failed states. |
| `FiatModal.tsx` | `FiatModal` | Props: `listing: Listing`, `onClose: () => void`, `onEscrowCreated: (txId, saleId) => void`. Legacy fiat payment modal with options: Pay with USE (escrow), Credit Card (Banxa widget redirect), Bank Transfer (Volt widget). Shows fiat quote from Banxa. |
| `ChatBox.tsx` | `ChatBox` | Props: `sale: Sale`, `myAddress: string`, `onClose: () => void`. In-sale messaging. Fetches messages from API, sends new messages. Shows other party's address, auto-scrolls, Enter to send. |
| `ReviewsSection.tsx` | `ReviewsSection` | Props: `sale?: Sale`, `myAddress?: string`, `sellerAddress?: string`. Shows reviews for a seller (fetched from API). Buyers on confirmed sales can leave a review (1-5 stars + text). Shows average rating. |
| `ErrorBoundary.tsx` | `ErrorBoundary` (class component) | Props: `children: ReactNode`. React error boundary. Catches render errors, shows styled error page with "Go Home" button that navigates to `/`. |

---

## 5. Server Routes (`server/index.js`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/challenge` | No | Generate a 32-byte random challenge nonce for Ergo wallet sign-in (stored in DB, 5 min TTL). |
| POST | `/api/auth/verify` | No | Verify Ergo signature (EIP-44 / blake2b + ergo-lib-wasm), issue JWT with session ID. |
| POST | `/api/auth/logout` | Yes | Revoke session by deleting `active_sessions` row. |
| POST | `/api/auth/evm-challenge` | No | Generate challenge for EVM wallet sign-in (0x-prefixed). |
| POST | `/api/auth/evm-verify` | No | Verify EVM signature via `ethers.verifyMessage`, issue JWT. |
| GET | `/api/use-price` | No | Placeholder USE/USD price oracle (returns `{ price: 1.0 }`). |
| GET | `/api/health` | No | Health check: pings PostgreSQL, returns `{ status: "ready" \| "connecting" \| "offline" }`. |
| GET | `/api/ergo/transactions/:address` | No | Proxy to Ergo Explorer API — fetches recent transactions for an address. Query params: `network`, `limit`. |
| GET | `/api/ergo/balance/:address` | No | Proxy to Ergo Explorer API — fetches token balances for an address. Query param: `network`. |
| GET | `/api/listings` | No | List all listings (ordered by created_at DESC). |
| GET | `/api/listings/:id` | No | Get a single listing by ID. |
| POST | `/api/listings` | Yes | Create a new listing. Requires `sellerAddress` to match auth. |
| GET | `/api/sales` | No | List all sales (ordered by created_at DESC). |
| GET | `/api/sales/:id` | No | Get a single sale by ID. |
| POST | `/api/sales` | Yes | Create a sale. Auth user must be buyer or seller. |
| PUT | `/api/sales/:id` | Yes | Update sale fields (status, txId, timestamps, etc.). Must be a participant. |
| GET | `/api/messages/:saleId` | No | Get all messages for a sale (ASC order). |
| POST | `/api/messages` | Yes | Send a message. Requires `senderAddress` to match auth. |
| GET | `/api/reviews/:sellerAddress` | No | Get all reviews for a seller. |
| POST | `/api/reviews` | Yes | Post a review. Requires `reviewerAddress` to match auth. Rating 1-5. |
| POST | `/api/payments` | Yes | Register a multi-chain payment (chain, token, amount, addresses, txHash). |
| GET | `/api/payments/:saleId` | No | Get all payments for a sale. |
| POST | `/api/ergopay/challenge` | No | Create ErgoPay auth challenge (for mobile wallet QR flow). Returns `ergopayUrl`. |
| GET | `/api/ergopay/auth/:requestId` | No | Serve `ErgoPayResponse` JSON for auth (fetched by mobile wallet). |
| GET | `/api/ergopay/auth/status/:requestId` | No | Poll ErgoPay auth status (pending/ready/failed). |
| POST | `/api/ergopay/build-escrow` | Yes | Build unsigned escrow transaction via ergo-lib-wasm for ErgoPay signing. Fetches UTXOs from Explorer, builds tx with correct registers, returns `ergopayUrl`. |
| GET | `/api/ergopay/pay/:requestId` | No | Serve `ErgoPayResponse` JSON for payment (fetched by mobile wallet). |
| GET | `/api/ergopay/pay/status/:requestId` | No | Poll ErgoPay payment status (pending/submitted/expired). |
| ALL | `/api/ergopay/callback` | No | ErgoPay callback endpoint (POST/GET). Verifies signature for auth type, issues JWT. Records `txId` for pay type. Redirects to status page. |
| GET | `/ergopay-callback` | No | HTML status page shown after ErgoPay redirect (success/failure/processing). |

---

## 6. Database Tables (PostgreSQL)

### `listings`

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT | PK |
| `title` | TEXT | NOT NULL |
| `description` | TEXT | NOT NULL, default '' |
| `price` | TEXT | NOT NULL (USE amount as string) |
| `seller_address` | TEXT | NOT NULL |
| `image_url` | TEXT | nullable |
| `image_cid` | TEXT | nullable (IPFS CID) |
| `created_at` | BIGINT | NOT NULL (epoch ms) |
| `cid` | TEXT | nullable |
| `asset_class` | TEXT | nullable (collectibles/electronics/etc.) |
| `jurisdiction` | TEXT | nullable |
| `planned_sales_volume` | TEXT | nullable |
| `accepted_mediators` | JSONB | default '[]' |
| `price_usd` | NUMERIC(20,6) | default 0 (added by ALTER TABLE migration) |

### `sales`

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT | PK |
| `listing_id` | TEXT | NOT NULL |
| `buyer_address` | TEXT | NOT NULL |
| `seller_address` | TEXT | NOT NULL |
| `mediator_address` | TEXT | NOT NULL, default '' |
| `price` | TEXT | NOT NULL |
| `nft_id` | TEXT | nullable |
| `tx_id` | TEXT | nullable |
| `escrow_box_id` | TEXT | nullable |
| `reserve_box_id` | TEXT | nullable |
| `status` | TEXT | NOT NULL, default 'pending' |
| `created_at` | BIGINT | NOT NULL |
| `claimed_at` | BIGINT | nullable |
| `confirmed_at` | BIGINT | nullable |
| `disputed_at` | BIGINT | nullable |
| `resolved_at` | BIGINT | nullable |

Indexes: `idx_sales_buyer`, `idx_sales_seller`

### `messages`

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT | PK |
| `sale_id` | TEXT | NOT NULL |
| `sender_address` | TEXT | NOT NULL |
| `text` | TEXT | NOT NULL |
| `created_at` | BIGINT | NOT NULL |

Index: `idx_messages_sale`

### `reviews`

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT | PK |
| `listing_id` | TEXT | NOT NULL |
| `sale_id` | TEXT | NOT NULL |
| `seller_address` | TEXT | NOT NULL |
| `reviewer_address` | TEXT | NOT NULL |
| `rating` | INTEGER | CHECK (1-5) |
| `text` | TEXT | default '' |
| `created_at` | BIGINT | NOT NULL |

Index: `idx_reviews_seller`

### `auth_challenges`

| Column | Type | Notes |
|---|---|---|
| `address` | TEXT | NOT NULL |
| `challenge` | TEXT | NOT NULL |
| `created_at` | BIGINT | NOT NULL |
| `expires_at` | BIGINT | NOT NULL |

Indexes: `idx_auth_challenges_addr`, `idx_auth_challenges_expires`. Cleaned up every 10 min.

### `active_sessions`

| Column | Type | Notes |
|---|---|---|
| `jti` | TEXT | PK (JWT ID) |
| `address` | TEXT | NOT NULL |
| `issued_at` | BIGINT | NOT NULL |
| `expires_at` | BIGINT | NOT NULL |

Indexes: `idx_sessions_address`, `idx_sessions_expires`. Cleaned up every 10 min.

### `ergopay_requests`

| Column | Type | Notes |
|---|---|---|
| `id` | TEXT | PK |
| `type` | TEXT | NOT NULL ('auth' or 'pay') |
| `address` | TEXT | nullable |
| `challenge_id` | TEXT | nullable |
| `challenge_hex` | TEXT | nullable |
| `reduced_tx_base64` | TEXT | nullable |
| `status` | TEXT | NOT NULL, default 'pending' |
| `signature` | TEXT | nullable |
| `tx_id` | TEXT | nullable |
| `token` | TEXT | nullable (JWT for auth results) |
| `created_at` | BIGINT | NOT NULL |
| `expires_at` | BIGINT | NOT NULL |

Index: `idx_ergopay_req_status`. Cleaned up every 10 min.

### `payments`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | PK (`gen_random_uuid`) |
| `sale_id` | TEXT | FK -> sales(id) |
| `chain` | VARCHAR(20) | NOT NULL ('bsc' or 'polygon') |
| `token` | VARCHAR(20) | NOT NULL ('USDT' or 'USDC') |
| `amount` | NUMERIC(20,6) | NOT NULL |
| `from_address` | VARCHAR(200) | NOT NULL |
| `to_address` | VARCHAR(200) | NOT NULL |
| `tx_hash` | VARCHAR(200) | nullable |
| `status` | VARCHAR(20) | default 'pending' |
| `confirmations` | INT | default 0 |
| `created_at` | TIMESTAMPTZ | default NOW() |
| `confirmed_at` | TIMESTAMPTZ | nullable |

Indexes: `idx_payments_sale`, `idx_payments_status`
