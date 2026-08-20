# Off-Ramp Architecture — Mahadex

## Overview

Two parallel off-ramp paths for converting USE → fiat:

| Path | Type | KYC | Speed | Complexity |
|------|------|-----|-------|------------|
| **Banxa Sell** | Centralized on-ramp reversal | Yes | Minutes | Low |
| **P2P Fiat** | Bisq-style escrowed trade | No | Hours-days | Medium |

Both are entry points from the **Profile page** ("Sell USE" button) and the **Fund Wallet** page.

---

## Path A — Banxa Sell (Centralized)

### Flow

```
User clicks "Sell USE"
  → Banxa widget opens (sell mode)
  → User enters bank details + amount
  → Banxa sends on-chain tx to user's Ergo wallet
  → User signs transfer of USE tokens to Banxa address
  → Banxa sends fiat to user's bank/card
```

### Integration Points

| Component | Location | Status |
|-----------|----------|--------|
| `fiatOnRamp.ts` | `src/services/fiatOnRamp.ts` | Buy only, **need sell** |
| Banxa widget | Embed or redirect | **need new function** |
| Profile CTA | `src/pages/Profile.tsx` | **need "Sell USE" button** |
| Fund Wallet page | `src/pages/FundWallet.tsx` | **need new page** |

### Banxa API (sell orders)

```
POST https://api.banxa.com/sell-orders/
{
  "coin_type": "ERG",          // or "USE" if registered
  "fiat_type": "USD",
  "fiat_amount": 500,
  "wallet_address": "9h...",
  "return_address": "9h...",   // where to send tokens if refund
  "reference": "mahadex-user-x"
}
→ Returns: { order_id, payment_url, crypto_amount, fee }
```

### Components to Build

1. **`fiatOffRamp.ts`** — new service file (sell quotes, order creation)
2. **`SellUseModal.tsx`** — Banxa sell widget wrapper
3. **`FundWallet.tsx`** — page with Buy + Sell tabs

---

## Path B — P2P Fiat (Bisq-style)

### Concept

New listing **purpose**: `fiat_sell` — seller offers USE for fiat via bank transfer, SEPA, card, or PayPal. Uses existing escrow mechanism.

### New Listing Purpose

```typescript
// extends existing Listing type
purpose: "rwa" | "fiat_sell" | "fiat_buy"
```

| Purpose | Who creates | Escrow | Payout |
|---------|-------------|--------|--------|
| `rwa` | Seller (RWA owner) | USE → escrow | NFT to buyer |
| `fiat_sell` | Seller (USE holder) | USE → escrow | Fiat to seller, USE to buyer |
| `fiat_buy` | Buyer (has fiat) | Fiat to seller | USE to buyer |

### P2P Fiat Trade Flow

```
1. Seller creates listing (purpose: "fiat_sell")
   - Amount of USE to sell
   - Fiat currency (USD, EUR, etc.)
   - Price per USE in fiat
   - Payment methods: [bank_transfer, sepa, card, paypal]
   - Min/max trade size
   - USE sent to escrow contract

2. Buyer finds listing, clicks "Buy"
   - Selects payment method
   - Escrow created (USE locked)

3. Buyer sends fiat off-chain
   - Uploads payment proof (screenshot, receipt)
   - Seller confirms receipt

4. Release escrow
   - Seller confirms fiat received
   - Escrow releases USE to buyer
   - Trade completed

5. Dispute (optional)
   - Mediator reviews payment proof
   - Mediator decides who gets USE
   - Escrow released accordingly
```

### Database Schema

```sql
-- Extend listings table
ALTER TABLE listings ADD COLUMN purpose VARCHAR(20) DEFAULT 'rwa';
ALTER TABLE listings ADD COLUMN fiat_currency VARCHAR(10);
ALTER TABLE listings ADD COLUMN fiat_price_per_use NUMERIC;
ALTER TABLE listings ADD COLUMN payment_methods TEXT[];  -- ['bank_transfer', 'sepa', 'card', 'paypal']
ALTER TABLE listings ADD COLUMN min_trade_size NUMERIC;
ALTER TABLE listings ADD COLUMN max_trade_size NUMERIC;

-- New table: fiat trade proofs
CREATE TABLE fiat_trade_proofs (
  id SERIAL PRIMARY KEY,
  sale_id VARCHAR(100) NOT NULL,
  proof_type VARCHAR(20) NOT NULL,  -- 'screenshot', 'receipt', 'bank_statement'
  ipfs_cid VARCHAR(100) NOT NULL,
  uploaded_by VARCHAR(100) NOT NULL,  -- buyer or seller address
  uploaded_at TIMESTAMP DEFAULT NOW(),
  description TEXT
);

-- Extend sales table
ALTER TABLE sales ADD COLUMN fiat_proof_id INTEGER REFERENCES fiat_trade_proofs(id);
ALTER TABLE sales ADD COLUMN fiat_confirmed_at TIMESTAMP;
```

### Components to Build

1. **`CreateFiatListing.tsx`** — form for creating fiat_sell listings
2. **`FiatTradeCard.tsx`** — card showing fiat trade status + payment proof upload
3. **`PaymentProofUpload.tsx`** — drag-n-drop for payment screenshots/receipts
4. **`FiatListings.tsx`** — browse page filtered to fiat_sell listings

### API Endpoints

```
POST   /api/fiat/trades/:saleId/proof     — upload payment proof (IPFS)
POST   /api/fiat/trades/:saleId/confirm    — seller confirms fiat received
POST   /api/fiat/trades/:saleId/dispute    — open dispute with mediator
GET    /api/fiat/listings?currency=USD      — list fiat sell listings
```

---

## Decision Point: Which Path First?

### Recommendation: **Banxa Sell first** (Path A)

| Criteria | Banxa Sell | P2P Fiat |
|----------|-----------|----------|
| Implementation time | 1-2 days | 1-2 weeks |
| User experience | Instant, familiar | Complex, novel |
| Regulatory | Banxa handles KYC/AML | Platform responsibility |
| Cost | 3-5% fee | 0-1% fee |
| Decentralization | Centralized | Decentralized |

**Banxa Sell = quick win.** Add "Sell USE" button → Banxa widget → done.

**P2P Fiat = phase 2.** When we have enough USE holders wanting to cash out without KYC friction.

---

## File Map

```
src/
├── services/
│   ├── fiatOnRamp.ts          ← existing (buy)
│   └── fiatOffRamp.ts         ← NEW (sell via Banxa)
├── pages/
│   ├── Profile.tsx             ← add "Sell USE" CTA
│   └── FundWallet.tsx          ← NEW (buy + sell tabs)
├── components/
│   ├── SellUseModal.tsx        ← NEW (Banxa sell wrapper)
│   ├── CreateFiatListing.tsx   ← NEW (P2P fiat form)
│   ├── FiatTradeCard.tsx       ← NEW (trade status + proof)
│   └── PaymentProofUpload.tsx  ← NEW (IPFS upload)
└── types/
    └── index.ts                ← add purpose, fiat fields

server/
├── index.js                    ← add fiat routes
└── migrations/
    └── 010_fiat_off_ramp.sql   ← NEW
```

---

## Security Considerations

1. **Payment proof verification** — Mediator must review screenshots before escrow release
2. **Double-spend prevention** — Fiat proof is tied to specific sale_id, one proof per sale
3. **Chargeback risk** — Fiat payments (especially card/PayPal) can be reversed. Mitigate by:
   - Requiring confirmed bank transfers (not reversible)
   - Holding USE in escrow until fiat is fully settled
   - Mediator review of bank statements for disputes
4. **KYC bypass** — P2P path deliberately avoids KYC. Platform must clearly disclaim this.

---

## Implementation Phases

### Phase 1: Banxa Sell (Week 1)
- [ ] `fiatOffRamp.ts` — Banxa sell API
- [ ] `SellUseModal.tsx` — widget wrapper
- [ ] `FundWallet.tsx` — buy + sell page
- [ ] Profile "Sell USE" button
- [ ] Test with Banxa sandbox

### Phase 2: P2P Fiat Listings (Week 2-3)
- [ ] DB migration for fiat fields
- [ ] `CreateFiatListing.tsx` — listing form
- [ ] `FiatListings.tsx` — browse page
- [ ] `PaymentProofUpload.tsx` — IPFS proof upload
- [ ] `FiatTradeCard.tsx` — trade status card
- [ ] Server API for fiat trades

### Phase 3: P2P Fiat Disputes (Week 4)
- [ ] Mediator review UI for payment proofs
- [ ] Dispute flow integration with existing mediator system
- [ ] Escrow release on fiat confirmation
