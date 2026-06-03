# Mahadex Project Roadmap

A decentralized RWA marketplace built on Ergo blockchain.

---

## Phase 0: Foundation ✅ (Done)

- [x] React + Vite + TypeScript + Tailwind CSS 4 project scaffold
- [x] Nautilus wallet connection via `window.ergoConnector`
- [x] Zustand stores with localStorage persistence (`useWalletStore`, `useAppStore`)
- [x] UI: Header with wallet connect/disconnect, network selector, balance display
- [x] UI: Home page with listing grid, `ListingCard` component
- [x] UI: Create Listing form with validation and asset class/jurisdiction fields
- [x] UI: Sales page with seller confirm / buyer tracking views
- [x] UI: FiatModal with 3 payment methods (ERG, Banxa, Volt)
- [x] OrbitDB service layer (`initOrbitDB`, `addListingToOrbitDB`, `getListingsFromOrbitDB`)
- [x] Ergo blockchain service layer (`createEscrowTransaction`, `confirmAndReleaseEscrow`, `mintNFTToBuyer`, `reclaimExpiredEscrow`)
- [x] Delayed signing service (`createDelayedSigningJob`, `confirmSale`, expiration events)
- [x] Fiat on-ramp wrappers (Banxa quote + widget URL, Volt widget init)
- [x] ErgoScript escrow contract source (`escrow.es`) with seller-confirm and buyer-reclaim paths
- [x] Testnet configuration and `TESTNET_GUIDE.md`
- [x] IPFS deploy script (Pinata)
- [x] `.env.example`, `.gitignore`

---

## Phase 1: Core On-Chain Integration (HIGH PRIORITY)

### 1.1 Deploy Real Escrow Contract to Testnet

- Compile `escrow.es` to ErgoTree hex using Fleet SDK or ergo-playground
- Create a deployment script (`scripts/deploy-contract.js`)
- Deploy to Ergo testnet and record the contract address
- Update `config.ts` → `TESTNET_CONFIG.escrowContractAddress`
- Verify on testnet explorer that the contract box is spendable
- **Test**: send ERG to contract, try both spending paths

### 1.2 Fix Escrow Creation TX

Current problem: `createEscrowTransaction()` builds outputs manually but the wallet's `sign_tx` expects a specific format matching Ergo's box model.

- Replace manual output assembly with Fleet SDK's `TransactionBuilder`
- Box ID derivation: after submission, derive escrow box ID from the transaction
- Compute `escrowBoxId = Blake2b256(txId ++ outputIndex)` and store it in the Sale
- **Test**: buy an item, confirm the escrow box exists on-chain

### 1.3 Fix NFT Minting TX

Current problem: `mintNFTToBuyer()` uses placeholder `tokenId: "self"`.

- Use Fleet SDK's `TokenBuilder` for proper token ID generation
- Mint token ID = `Blake2b256(firstInputBoxId ++ outputIndex)`
- Use correct register encoding for EIP-004:
  - R4 = `Coll[Byte]` JSON metadata with length prefix
  - R5 = `Coll[Byte]` image link (optional)
  - R6 = `Int` timestamp of purchase
- **Test**: complete a sale, verify the NFT exists in buyer's wallet with correct metadata

### 1.4 Fix Delayed Signing Time-Lock

Current problem: `SIGNING_WINDOW_BLOCKS = 100`, should be `720` (24h).

- Update `config.ts`:
  - Testnet: `720` blocks (~24h)
  - Mainnet: `1440` blocks (~48h)
- Ensure the escrow contract respects the block height, not wall-clock time
- Persist signing jobs in IndexedDB so they survive page refresh
- **Test**: create a sale, simulate block passing, verify auto-refund path

### 1.5 Balance Fetching

Current problem: wallet balance shows `null` initially.

- Call `window.ergo.get_balance()` on connect
- Poll every 30s via `refreshBalance()`
- Display in Header with proper nanoERG → ERG conversion
- **Test**: connect wallet, see balance update in real-time

### 1.6 Wallet Reconnection on Page Load

- On `connect()`, call `nautilus.isConnected()` before showing the button
- If the wallet was previously connected (from localStorage `address`), auto-try reconnect silently
- **Test**: refresh the page → wallet should auto-connect without user action

---

## Phase 2: Data Persistence & Decentralization (HIGH PRIORITY)

### 2.1 Fix OrbitDB Browser Compatibility

Current problem: OrbitDB identity uses filesystem paths that don't exist in browsers.

- Replace OrbitDB's `Identities` with in-memory browser-compatible identity
- Use `idb` (IndexedDB) as the datastore backend for Helia blockstore
- Remove `@ts-expect-error` by properly installing types
- **Test**: init OrbitDB in a browser tab, verify listings persist across refresh

### 2.2 OrbitDB Bootstrap Peers

Current problem: each browser runs an isolated OrbitDB instance with no peers.

- Add well-known IPFS bootstrap peers for OrbitDB to discover each other
- Use Pinata's free IPFS relay, or run a public OrbitDB relay node
- Connect buyers and sellers via a shared OrbitDB address
- **Test**: two browser tabs connect to the same OrbitDB, listings sync in real-time

### 2.3 Pinata Image Upload from Create Listing

Current problem: image URL is a user-provided link (XSS risk).

- Add image upload button to Create Listing form
- Upload to IPFS via Pinata's pinned API
- Store the IPFS CID in `listing.imageCid`
- Image rendering via `https://gateway.pinata.cloud/ipfs/{cid}`
- Add file type validation (JPEG, PNG, WEBP, max 10MB)
- **Test**: create a listing with an image, verify it renders from Pinata

### 2.4 Listing Sync and Conflict Resolution

Current problem: multiple users creating listings on different OrbitDB peers.

- Implement CRDT-based sync (OrbitDB handles this natively with document store)
- Add `lastModifiedAt` field to `Listing` type
- On conflict, keep the one with latest `lastModifiedAt`
- Add "Load more" pagination (infinite scroll)

---

## Phase 3: Testing Infrastructure

### 3.1 Unit Tests

- Install Vitest: `npm install -D vitest @testing-library/react @testing-library/jest-dom`
- Test `calculateFee()` for edge cases (0 price, large values, decimal precision)
- Test `delayedSigning` state machine: create → confirm, create → expire, create → double-confirm
- Test wallet store: connect/disconnect, balance refresh, persistence
- **Files**: `src/**/*.test.ts` alongside source files

### 3.2 Integration Tests with Ergo Testnet

- Use Fleet SDK's `MockChain` for unit-level Ergo transaction testing
- Write a test that simulates the full buy flow:
  1. Create a listing in OrbitDB
  2. Build and submit an escrow transaction to testnet (real chain)
  3. Mine blocks to test time-lock
  4. Verify contract outputs match expected fee split
- Write a test for NFT minting:
  1. Build an NFT issuance transaction
  2. Verify token ID derivation
  3. Verify metadata in R4 registers
- **Requirements**: Nautilus wallet with testnet ERG, testnet API key

### 3.3 CI/CD Pipeline

- GitHub Actions workflow: `.github/workflows/ci.yml`
- On push: `npm run typecheck` → `npm run test` → `npm run build`
- On tag: build + deploy to IPFS via Pinata
- Optional: deploy to Fleek or Unstoppable Domains

---

## Phase 4: Security & Production Readiness

### 4.1 Input Sanitization

- DOMPurify on title and description (XSS prevention)
- Image URL validation: only `https://` scheme, no `javascript:` or `data:` URIs
- Price validation: minimum 0.001 ERG, max 100,000 ERG
- Max string lengths enforced on backend (or client-side)

### 4.2 Error Boundaries

- React `<ErrorBoundary>` wrapping each page
- User-friendly error messages instead of `alert()` popups
- Network error retry logic for failed transactions
- Wallet disconnection detection during transaction signing

### 4.3 Proper Fee Configuration

- Remove hardcoded `"platform_address_here"` and `"testnet_platform_wallet_here"`
- Platform wallet as env var: `VITE_PLATFORM_WALLET_ADDRESS`
- Escrow contract address configurable per network
- Fee percentage in `config.ts` (not hardcoded in multiple files)

### 4.4 Backend Proxy for Sensitive APIs

Current problem: `VITE_BANXA_API_KEY` and `VITE_VOLT_API_KEY` in client bundle.

- Lightweight Node.js/Cloudflare Worker proxy:
  - `/api/banxa/quote` → forwards to Banxa with server-side key
  - `/api/banxa/orders` → creates orders with server-side key
  - `/api/volt/widget` → returns Volt widget config with server-side key
- Client only sees public API keys (or no keys at all)

### 4.5 Security Audit

- Ensure `package.json` has no critical vulnerabilities: `npm audit`
- Review all `window.ergo` and `window.ergoConnector` usages for sandboxing
- Check that transaction building doesn't allow signer to be tricked
- Ensure the escrow contract cannot be drained by a third party

---

## Phase 5: Features & UX (MEDIUM PRIORITY)

### 5.1 Search, Filtering, Pagination

- Search bar on Home page (filters by title, description, asset class)
- Filter sidebar: by price range, asset class, jurisdiction, seller
- Pagination / infinite scroll for listing grid
- Sort: newest first, cheapest first, most expensive first

### 5.2 Seller Reputation

- On-chain reputation: a "positive sale" increments a seller's score
- Display seller score on `ListingCard` (e.g., "★ 4.2 (12 sales)")
- Optionally implement reviews via OrbitDB (immutable, content-addressed)
- Anti-spam: require a minimum wallet age or deposit for listing

### 5.3 RWA-Specific Metadata

- Add more fields to `Listing` type:
  - `assetSerialNumber: string` (for collectibles)
  - `condition: 'new' | 'like-new' | 'used' | 'damaged'`
  - `provenanceDocs: string[]` (IPFS CIDs of ownership docs)
  - `shippingFrom: string` (country/region)
- Display these fields in `ListingCard` and detail view
- Store in OrbitDB registers alongside the listing

### 5.4 Dispute Resolution

- Mediator role: a third-party Ergo address that can release escrow
- Contract adds a third spending path: `mediatorPubKey && (sellerPubKey || buyerPubKey)`
- UI: "Raise dispute" button → opens chat/log channel
- Time-locked resolution period (e.g., 7 days)

### 5.5 Listings Detail Page

- Current: listing card links to nothing
- Add `/listing/:id` route with full detail view
- Larger images, full description, seller info, transaction history
- "Report listing" button
- Share button → copies IPFS link

### 5.6 Fiat UX Improvements

- Show Banxa and Volt estimates on the buy button without modal
- "Buy with Fiat" opens the widget in an iframe or new tab
- Fiat payment status tracking (webhook integration)
- Display equivalent fiat price next to ERG price on listing cards

---

## Phase 6: Deployment & Scaling (LOW PRIORITY)

### 6.1 Fix IPFS Deploy Script

Current problem: `scripts/deploy-ipfs.js` uses incompatible Node APIs.

- Rewrite using `pinata-web3` SDK
- Or use `kubo` CLI via `child_process.exec`
- Or use Fleek CLI for CI/CD deployments
- Support `Unstoppable Domains` resolution: update CID when deploying

### 6.2 Mainnet Deployment Checklist

- Compile escrow contract for mainnet
- Deploy contract to Ergo mainnet (requires real ERG)
- Update `MAINNET_CONFIG` in `config.ts`
- Set up production Pinata account (paid tier for image hosting)
- Set up Banxa production keys
- Set up Volt production keys
- Run full security audit
- Publish `LICENSE` file (AGPL or MIT)
- Write `README.md` with full documentation
- Deploy to IPFS + Unstoppable Domains (`mahadex.crypto`)

### 6.3 Scaling Considerations

- OrbitDB performance: shard by asset class or region
- IPFS gateway fallback: multiple gateway URLs for reliability
- Caching: service worker for IPFS content
- Rate limiting on fiat endpoints
- Analytics (user-count, listing-count, sale-volume) via OrbitDB

---

## Summary Table

| Phase | Effort | Risk | Impact |
|-------|--------|------|--------|
| 1. Core On-Chain | 2 weeks | HIGH | Must work for MVP |
| 2. Data Persistence | 1 week | MEDIUM | Must work for MVP |
| 3. Testing | 1 week | LOW | Required for confidence |
| 4. Security | 1 week | MEDIUM | Go-lock blocker |
| 5. Features & UX | 3 weeks | LOW | Nice to have |
| 6. Deployment | 1 week | LOW | After everything else |

**MVP definition**: Phases 1 + 2 working end-to-end on Ergo testnet.
