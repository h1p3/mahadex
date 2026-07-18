# Mahadex Architecture

## 1. Overview

Мультичейн RWA маркетплейс с поддержкой мобильных кошельков (ErgoPay + WalletConnect для EVM).

Сети (mainnet-only):
- **Ergo** — оплата в USE через Nautilus (десктоп) или ErgoPay (мобильный)
- **BNB Smart Chain** — оплата USDT через Trust Wallet / WalletConnect
- **Polygon** — оплата USDC через Trust Wallet / WalletConnect

```
Frontend (React + Zustand + Tailwind + Vite)
  ├── Ergo (Nautilus)     ─── USE payment, ErgoPay mobile, EIP-44 auth
  ├── EVM (Trust Wallet)  ─── USDT/USDC payment, personal_sign auth
  └── Server (Express + PostgreSQL)
       ├── Auth: Ergo (ergo-lib-wasm + blake2b) + EVM (ethers.verifyMessage)
       ├── CRUD: Listings / Sales / Messages / Reviews
       ├── ErgoPay (EIP-0020): QR + callback для мобильных кошельков
       ├── Payment verification: Ergo Explorer proxy + BSC/Polygon RPC watcher
       ├── Ergo Explorer proxy: /api/ergo/transactions, /api/ergo/balance
       └── Price oracle: GET /api/use-price (1 USE ≈ 1 USD, placeholder)
```

Цены указываются в USE (3 decimals, 1 USE ≈ 1 USD).

---

## 2. Blockchains & Tokens

| Сеть | Кошелёк | Токен | Статус |
|------|---------|-------|--------|
| **Ergo** | Nautilus (ext) / ErgoPay (mobile) | USE | ✅ Работает |
| **BNB Smart Chain** | Trust Wallet / WalletConnect | USDT (BEP-20) | ✅ Работает |
| **Polygon** | Trust Wallet / WalletConnect | USDC (PoS) | ✅ Работает |

### 2.1 USE Token (Ergo)

- Token ID (mainnet): `a55b8735ed1a99e46c2c89f8994aacdf4b1109bdcf682f1e5b34479c6e392669`
- Decimals: 3
- USE баланс отображается в хедере (parseInt(balance) / 1e3)

### 2.2 USDT на BSC

- Mainnet: `0x55d398326f99059fF775485246999027B3197955`
- Testnet: `0x7ef95a0FEE0Dd31b22626fA2e10Ee6A223F8a684`

### 2.3 USDC на Polygon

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
  → QR-код → мобильный кошелёк сканирует
  → GET /api/ergopay/auth/:requestId → ErgoPayResponse { signMessage }
  → Кошелёк подписывает, редиректит на callback
  → GET /api/ergopay/auth/status/:requestId (polling) → JWT
```

Верификация: `ergo-lib-wasm-nodejs` + blake2b256 (EIP-44).
Callback: `/api/ergopay/callback?requestId=...&address=...&signature=...`

### 3.2 EVM (Trust Wallet / MetaMask)

```
POST /api/auth/evm-challenge → { challenge }
  → provider.request({ method: "personal_sign", params: [challenge, account] })
  → POST /api/auth/evm-verify { address, signature }
  → JWT { address, chain: "evm", jti }
```

Верификация: `ethers.verifyMessage(challenge, signature)`.

### 3.3 JWT & Sessions

- Payload: `{ address, chain, jti }`
- TTL: 24h (конфигурируется `JWT_EXPIRES_IN`)
- Сервер проверяет каждую сессию через `active_sessions` таблицу
- `POST /api/auth/logout` удаляет сессию из БД
- Expired challenges и sessions чистятся каждые 10 минут

---

## 4. Payment Flow

### 4.1 USE (Ergo) через Nautilus

```
Buyer → Nautilus → createEscrowTransaction():
   1. Получает UTXOs из кошелька
   2. Строит escrow-buyer box с правильными registers (R4-R9)
   3. Подписывает через Nautilus
   4. Отправляет в Ergo мемпул
→ sale создаётся со статусом "pending"
→ Seller подтверждает (delayed signing) → статус "confirmed"
```

### 4.2 USE (Ergo) через ErgoPay (Mobile)

```
Buyer → PaymentSelector → POST /api/ergopay/build-escrow
  → Сервер:
     1. Fetches UTXOs через Ergo Explorer API
     2. Строит unsigned escrow tx через ergo-lib-wasm
     3. Создаёт ReducedTransaction, возвращает ergopayUrl
  → QR-код → мобильный кошелёк
  → Кошелёк подписывает и отправляет tx
  → Callback → статус "submitted"
  → Frontend polling → onEscrowCreated()
```

### 4.3 USDT (BSC) / USDC (Polygon)

```
Buyer → Trust Wallet → eth_sendTransaction с calldata transfer()
  → Сервер:
     1. Регистрирует payment в БД
     2. Payment watcher (services/payment-watcher.js) каждые 30с
        проверяет tx на BSC/Polygon RPC
     3. После 6 подтверждений → статус "confirmed", sale → "confirmed"
```

### 4.4 Delayed Signing (Seller Confirm)

```
Seller → PaymentSelector → createDelayedSigningJob():
   1. Сохраняет job в IndexedDB
   2. 24h таймер (проверка каждые 30с)
   3. Seller нажимает "Confirm" → статус "confirmed"
   4. Если таймер истёк → статус "refunded"
```

---

## 5. Backend (Express + PostgreSQL)

### 5.1 Серверные эндпоинты

```
Auth:
  POST   /api/auth/challenge          — Ergo challenge
  POST   /api/auth/verify             — Ergo verify + JWT
  POST   /api/auth/logout             — Revoke session
  POST   /api/auth/evm-challenge      — EVM challenge
  POST   /api/auth/evm-verify         — EVM verify + JWT

ErgoPay (EIP-0020):
  POST   /api/ergopay/challenge       — Создать auth challenge для ErgoPay
  GET    /api/ergopay/auth/:id        — ErgoPayResponse для auth
  GET    /api/ergopay/auth/status/:id — Poll auth status
  POST   /api/ergopay/build-escrow    — Построить unsigned tx для ErgoPay
  GET    /api/ergopay/pay/:id         — ErgoPayResponse для payment
  GET    /api/ergopay/pay/status/:id  — Poll payment status
  ALL    /api/ergopay/callback        — Callback от мобильного кошелька
  GET    /ergopay-callback            — Страница статуса

CRUD:
  GET    /api/listings                — Все листинги
  GET    /api/listings/:id            — Один листинг
  POST   /api/listings                — Создать листинг (auth)
  GET    /api/sales                   — Все продажи
  GET    /api/sales/:id               — Одна продажа
  POST   /api/sales                   — Создать продажу (auth)
  PUT    /api/sales/:id               — Обновить продажу (auth)
  GET    /api/messages/:saleId        — Сообщения продажи
  POST   /api/messages                — Отправить сообщение (auth)
  GET    /api/reviews/:sellerAddress  — Отзывы продавца
  POST   /api/reviews                 — Оставить отзыв (auth)

Payments:
  POST   /api/payments                — Зарегистрировать платёж (auth)
  GET    /api/payments/:saleId        — Платежи продажи

Ergo Explorer Proxy:
  GET    /api/ergo/transactions/:address  — Транзакции адреса
  GET    /api/ergo/balance/:address       — Баланс адреса

Other:
  GET    /api/health                  — Health check
  GET    /api/use-price               — USE/USD oracle (placeholder)
```

### 5.2 Payment Watcher

- `server/services/payment-watcher.js`
- Каждые 30с проверяет pending payments на BSC/Polygon
- Верифицирует ERC-20 Transfer events через ethers.js
- Требует 6 подтверждений
- Обновляет статус payments и sales

### 5.3 База данных PostgreSQL

**Таблицы:**
- `listings` — листинги (title, description, price, seller, image, asset class, jurisdiction, mediators, price_usd)
- `sales` — продажи (buyer, seller, mediator, price, status, tx_id, escrow/reserve box ids, timestamps)
- `messages` — сообщения чата (sale, sender, text)
- `reviews` — отзывы (listing, sale, seller, reviewer, rating, text)
- `auth_challenges` — nonce для аутентификации (address, challenge, expires)
- `active_sessions` — активные JWT сессии (jti, address, expires)
- `payments` — мультичейн платежи (chain, token, amount, addresses, tx_hash, status)
- `ergopay_requests` — ErgoPay запросы (type, address, challenge, reduced_tx, status, signature, token)

**Инфраструктура:**
- PostgreSQL 16 + Patroni (HA кластер) + pgBouncer (порт 6432)
- Read replicas через pgBouncer read-only порт 6433

---

## 6. Frontend

### 6.1 State Management (Zustand + persist)

| Store | Ключевые поля | Persistence |
|-------|---------------|-------------|
| `walletStore` | connected, address, balance, useBalance, network (mainnet) | mahadex-wallet |
| `evmWalletStore` | connected, address, chainId, chain, balances | mahadex-evm-wallet |
| `authStore` | token, address, chain (ergo/evm) | mahadex-auth |
| `appStore` | listings[], sales[] | mahadex-data |

### 6.2 Services

| Файл | Назначение |
|------|------------|
| `api.ts` | HTTP клиент для REST API (с auth headers) |
| `auth.ts` | Auth API (challenge/verify для Ergo и EVM) |
| `ergo.ts` | Построение Ergo-транзакций (escrow, claim, confirm, refund, dispute, NFT minting) |
| `ergoChain.ts` | Ergo Explorer proxy клиент (transactions, balances) |
| `delayedSigning.ts` | Менеджер отложенного подписания (IndexedDB, 24h таймер) |
| `fiatOnRamp.ts` | Fiat on-ramp (Banxa, Volt) |
| `pinata.ts` | Загрузка изображений на IPFS через Pinata |

### 6.3 Pages & Routes

| Route | Компонент | Функционал |
|-------|-----------|------------|
| `/` | Home | Герой, статистика, сетка листингов, PaymentSelector |
| `/create` | CreateListing | Форма создания листинга, загрузка изображения |
| `/listing/:id` | ListingPage | Детальный просмотр, покупка, отзывы |
| `/sales` | Sales | Управление продажами (seller/buyer табы, delayed signing) |
| `/profile` | Profile | 3 таба: Transactions / Sales / Purchases |

### 6.4 Components

| Компонент | Назначение |
|-----------|------------|
| `Header` | Навигация, connect modal (Nautilus/ErgoPay/TW), USE balance, 10 языков |
| `ListingCard` | Карточка листинга (image, title, price, seller) |
| `PaymentSelector` | Выбор метода оплаты (USE/Nautilus, ErgoPay/Mobile, USDT/BSC, USDC/Polygon) |
| `ErgoPayModal` | QR-код + polling для ErgoPay auth/payment |
| `FiatModal` | Fiat оплата (Banxa, Volt) — legacy |
| `ChatBox` | Чат buyer/seller внутри продажи |
| `ReviewsSection` | Отзывы продавца (просмотр + форма) |
| `ErrorBoundary` | React error boundary |

---

## 7. Contracts (ErgoScript)

### 7.1 Escrow Contract (3-state)

```
R4: seller_pk  (SigmaProp)
R5: buyer_pk   (SigmaProp)
R6: mediator_pk (SigmaProp)
R7: state      (Int: 0=Active, 1=Claimed, 2=Disputed)
R8: deadline   (Int: claim_by блок)
R9: inspection (Int: inspection_window блоков)

Состояния:
  Active ──seller claims──→ Claimed ──buyer confirms──→ Confirmed
    │                          │
    ├──buyer refund────────────┤
    │                          └──inspection timeout──→ Timed Release
    └──dispute─────────────────→ Disputed ──mediator──→ Resolved
```

### 7.2 Reserve Contract

- Holds 10% of planned sales volume от продавца
- Fee total вычитается из резерва при любой завершённой сделке
- При dispute — требуется подпись медиатора

### 7.3 Fee Architecture

```
fee_total = price × feeBp / 10000        (feeBp = 50 = 0.5%)
fee_mediator = fee_total × mediatorFeeBp / 10000   (mediatorFeeBp = 5000 = 50%)
fee_platform = fee_total − fee_mediator
```

---

## 8. Differences from `ergo-marketplace-main/`

Директория `ergo-marketplace-main/` содержит оригинальный референсный marketplace (документация: DESIGN.md, VISION.md, README.md). Mahadex — форк с существенными изменениями:

| Аспект | ergo-marketplace-main | Mahadex |
|--------|----------------------|---------|
| **Цена** | ERG | USE (1 USE ≈ 1 USD) |
| **Сеть** | Testnet + Mainnet | Mainnet-only |
| **EVM** | ❌ | ✅ BSC (USDT) + Polygon (USDC) |
| **Mobile** | ❌ | ✅ ErgoPay (EIP-0020) + WalletConnect |
| **Auth** | Nautilus только | Nautilus + ErgoPay + EVM (personal_sign) |
| **Profile** | ❌ | ✅ 3-tab profile с транзакциями |
| **База** | JSON файлы | PostgreSQL + Patroni + pgBouncer |
| **Fiat** | ❌ | ✅ Banxa + Volt on-ramp |
| **Chat** | ❌ | ✅ Buyer/seller messaging |
| **Reviews** | ❌ | ✅ Rating 1-5 + text |
| **NFT Receipt** | ❌ | ✅ Mint на успешную сделку |
| **Delayed signing** | ❌ | ✅ IndexedDB 24h timer |
| **JWT sessions** | ❌ | ✅ Server-side session management |
| **Explorer proxy** | ❌ | ✅ CORS-free Ergo API proxy |
| **USE balance** | Только ERG | ✅ USE token + ERG balance |
| **Locales** | en только | 10 языков (i18next) |
| **Contracts** | Простой escrow | 3-state escrow + reserve contract |
