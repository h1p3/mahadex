# Mahadex Roadmap

Мультичейн RWA маркетплейс с оплатой в USE (Ergo) и USDT/USDC (BSC/Polygon).

---

## Phase 0: Foundation ✅

- [x] React + Vite + TypeScript + Tailwind CSS 4 scaffold
- [x] Nautilus wallet connection via `window.ergoConnector`
- [x] Zustand stores with localStorage persistence
- [x] Header с wallet connect/disconnect, баланс
- [x] Home page с listing grid, ListingCard
- [x] Create Listing форма с валидацией
- [x] Sales page
- [x] Сервер: Express + PostgreSQL + JWT auth
- [x] ChatBox, ReviewsSection
- [x] EIP-44 auth (Ergo challenge → JWT)
- [x] persist middleware для authStore и walletStore
- [x] Замена `<a href>` на `<Link to>` (SPA)
- [x] USE-only UI (ERG удалён)
- [x] Исправление EIP-44 для Nautilus v2 (network byte = 0x00)
- [x] Wallet reconnect логика (silent connect)
- [x] Автоматический сброс auth при смене кошелька

---

## Phase 1: USE Stablecoin Payments (IN PROGRESS)

### 1.1 Модель данных
- [ ] `listings.price_usd` — основная цена в USD
- [ ] `sales.currency` — 'USE' | 'USDT' | 'USDC'
- [ ] `payments` таблица

### 1.2 API endpoints
- [ ] `GET /api/use-price` — курс USE→USD
- [ ] `GET /api/listings?currency=USE` — фильтрация
- [ ] `POST /api/payments/create` — создать платёж
- [ ] `POST /api/payments/confirm` — подтвердить платёж

### 1.3 Фронтенд USE
- [ ] PaymentSelector: USE / USDT / USDC
- [ ] USE payment flow через Nautilus (Fleet SDK tx)
- [ ] Статус платежа в реальном времени

### 1.4 Бэкенд USE
- [ ] Верификация USE-транзакции через Explorer API
- [ ] Обработчик подтверждений

### 1.5 Тестнет TUSE
- [ ] ❌ **Блокировка**: Ergo testnet инфраструктура не работает
- [ ] Подписанная tx в `tuse_tx.json` (Token ID: `7384d8f0...`)
- [ ] Отправить вручную через Nautilus когда тестнет восстановится
- [ ] Либо работать сразу с mainnet USE

---

## Phase 2: Multi-Chain (Trust Wallet)

### 2.1 Инфраструктура
- [ ] WalletConnect Project ID (https://cloud.walletconnect.com/)
- [ ] RPC endpoints: BSC Testnet, Polygon Amoy
- [ ] BSC Mainnet RPC (public или Infura/Alchemy)
- [ ] Polygon Mainnet RPC

### 2.2 Фронтенд — WalletConnect
- [ ] `evmWalletStore.ts` — Zustand store
- [ ] `useWalletConnect.ts` — хук инициализации
- [ ] Trust Wallet browser extension / WalletConnect QR
- [ ] `PaymentSelector` компонент (все варианты оплаты)
- [ ] `TrustWalletPayment` компонент (UI оплаты)
- [ ] EVM auth (personal_sign → JWT)

### 2.3 Бэкенд — EVM
- [ ] `POST /api/auth/evm-challenge`
- [ ] `POST /api/auth/evm-verify` (ethers.verifyMessage)
- [ ] `services/payment-watcher.js` — polling USDT/USDC транзакций
- [ ] Верификация: количество, токен, confirmations

### 2.4 Тестнет
- [ ] BSC Testnet: получение tBNB + tUSDT
- [ ] Polygon Amoy: получение tMATIC + tUSDC
- [ ] Фулл тест всех платёжных сценариев

---

## Phase 3: Escrow & Disputes (Опционально)

### 3.1 Ergo Escrow
- [ ] Компиляция escrow.es через Fleet SDK
- [ ] Развёртывание на mainnet
- [ ] Интеграция с USE payment

### 3.2 EVM Escrow
- [ ] Escrow-контракт на BSC (Solidity)
- [ ] Escrow-контракт на Polygon (Solidity)
- [ ] UI для диспутов

### 3.3 Keeper Bot
- [ ] Timed release / refund
- [ ] Mediation timeout fallback

---

## Phase 4: Production

### 4.1 Mainnet Deployment
- [ ] Production server: 144.31.233.57
- [ ] SSH deploy script
- [ ] Nginx + SSL
- [ ] `dotenv` отсутствует на продакшене (удалён import)

### 4.2 Security
- [ ] DOMPurify на сообщениях/отзывах
- [ ] ErrorBoundary
- [ ] Rate limiting
- [ ] Audit JWT / session management

### 4.3 UX
- [ ] Search / фильтры
- [ ] Seller reputation
- [ ] Listing detail page
- [ ] История платежей

---

## Phase 5: Expansion (Future)

- [ ] Ethereum mainnet (ERC-20 USDT/USDC)
- [ ] Solana (USDC)
- [ ] Fiat on-ramp (Banxa, Volt)
- [ ] Мобильное приложение (WalletConnect mobile)
- [ ] Свой USE-оракул (децентрализованный)
- [ ] Система рефералов

---

## Summary Table

| Phase | Effort | Risk | Impact |
|-------|--------|------|--------|
| 1. USE Payments | 1-2 weeks | MEDIUM | Core feature |
| 2. Multi-Chain | 2-3 weeks | HIGH | Major expansion |
| 3. Escrow | 2 weeks | HIGH | Trust layer |
| 4. Production | 1 week | MEDIUM | Go-live |
| 5. Future | varies | LOW | Nice-to-have |
