# Mahadex — Ergo Testnet Testing Guide

## Quick Start (5 minutes)

### 1. Install Nautilus Wallet (Testnet)

1. Install Chrome extension: https://nautiluswallet.io/
2. Open Nautilus → Settings → Network → select **Testnet**
3. Create/import a wallet and save seed phrase
4. Go to https://testnet.ergoplatform.org/faucet
5. Request testnet ERG (free, ~10 ERG per request)

### 2. Run Mahadex locally

```bash
cd mahadex
cp .env .env.local   # copy to .env.local (gitignored)
npm run dev
```

Open http://localhost:3000

### 3. Connect Wallet

1. Click **"Connect Wallet"** in the top right
2. Approve in Nautilus popup
3. Switch network selector to **Testnet**
4. You should see your address and balance

---

## Testing the Full Flow

### Step 1: Create a Listing

1. Click **"Create Listing"** in the nav
2. Fill in:
   - Title: `Test Watch`
   - Description: `A test vintage watch for testnet`
   - Price: `1.5` ERG
   - Asset Class: `Collectibles`
3. Click **"Create Listing (Free)"**
4. The listing should appear on the home page

### Step 2: Buy with ERG

1. Open a **second browser profile** (or incognito) with a different Nautilus wallet
2. Connect the second wallet (must have testnet ERG)
3. Find the listing on home page
4. Click **"Buy with ERG"**
5. Confirm the escrow transaction in Nautilus
6. You should see "Escrow Created!" confirmation

### Step 3: Confirm Sale (as Seller)

1. Switch back to the **seller's browser profile**
2. Go to **"Sales"** page
3. You should see the pending sale with countdown
4. Click **"Confirm"**
5. Confirm the release transaction in Nautilus
6. Sale status changes to **confirmed**

### Step 4: Check on Explorer

Visit https://testnet.ergoplatform.org/ and search for the transaction ID.

---

## What Each Transaction Does

### Escrow Creation (Buyer)
```
Buyer sends X ERG → Escrow Contract Box
- Box holds full price
- Registers: sellerPubKey, platformPubKey, timeLockBlocks
- Time-lock: 720 blocks (~24 hours)
```

### Sale Confirmation (Seller)
```
Escrow Box (X ERG) → 3 outputs:
  Output 0: Seller receives (X - 3.7%) ERG
  Output 1: Platform receives (X * 3.7%) ERG
  Output 2: Miner fee (0.0011 ERG)
```

### Auto-Refund (if seller doesn't confirm)
```
After 720 blocks:
Escrow Box (X ERG) → Buyer receives (X - 0.0011) ERG
```

---

## Troubleshooting

### "No UTXOs available"
Your wallet has no testnet ERG. Use the faucet: https://testnet.ergoplatform.org/faucet

### "Transaction failed"
- Check Nautilus wallet is on Testnet
- Ensure you have enough ERG for the price + miner fee
- Check browser console (F12) for details

### Listing doesn't appear
- OrbitDB connection is local (no peers yet)
- Listings persist in localStorage even if OrbitDB is unavailable
- Refresh the page to load from localStorage

### Seller confirmation doesn't show
- The delayed signing job is in-memory (module scope)
- Refresh won't lose it during the same session
- If page fully closes, the job is lost (demo limitation)

---

## Architecture on Testnet

```
Browser A (Buyer)           Browser B (Seller)
     │                           │
     ├─ Connect Nautilus         ├─ Connect Nautilus
     ├─ Create Listing           │
     ├─ Click "Buy"              │
     ├─ Sign escrow TX           │
     │    │                      │
     │    └─→ Ergo Testnet ←─────┤
     │         │                 │
     │         ├─ Escrow Box     │
     │         │                 │
     │         │    ┌────────────┘
     │         │    │
     │         │    ├─ Go to /sales
     │         │    ├─ See pending sale
     │         │    ├─ Click "Confirm"
     │         │    └─ Sign release TX
     │         │
     │         ├─ Seller gets 96.3%
     │         ├─ Platform gets 3.7%
     │         └─ NFT minted to buyer
```

---

## Limitations (Demo)

1. **Escrow contract address is a placeholder** — real deployment requires compiling the ErgoScript
2. **Platform wallet is a placeholder** — fees go to the configured testnet address
3. **NFT minting is simulated** — real token minting requires proper boxId derivation
4. **Delayed signing jobs are in-memory** — not persisted across page refreshes
5. **OrbitDB is local-only** — no IPFS peer discovery without a bootstrap node
6. **Fiat on-ramps are sandbox** — Banxa/Volt testnet keys needed for real integration

---

## Next Steps for Production

1. Compile `escrow.es` with Fleet SDK → deploy contract to testnet
2. Update `config.ts` with real contract address and platform wallet
3. Set up Pinata pinning for listing images
4. Add OrbitDB bootstrap peers for cross-browser sync
5. Implement proper NFT minting with EIP-004 metadata
6. Add backend proxy for fiat API keys (don't expose in client)
