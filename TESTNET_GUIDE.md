# Mahadex — Testnet Testing Guide

Гайд по получению тестнетовых средств и тестированию мультичейн оплаты.

---

## 1. Ergo Testnet — USE (TUSE)

### ⚠️ Статус: тестнетовая инфраструктура Ergo нестабильна

На момент разработки (июль 2026) Ergo testnet explorer API
(`api-testnet.ergoplatform.com`) не принимает отправку транзакций (503).
P2P-пиры тестнета также недоступны.

**Token ID для TUSE (когда будет заминен):**
`7384d8f08b588a3a37900be46a0a97f517fc103988582559844a64f2cf40f36a`

**Подписанная транзакция минта** сохранена в `tuse_tx.json`.
Отправить вручную через Nautilus:
1. Установить Nautilus: https://nautiluswallet.io/
2. Network → Testnet
3. Импортировать сид-фразу: `ritual skull clap witness little ceiling pyramid planet soon enemy monitor ketchup pave upon glare`
4. Send → Advanced → вставить JSON из `tuse_tx.json` → отправить

### Получение тестнет ERG
- Фаусет: https://testnet.ergoplatform.org/faucet
- ~10 ERG за запрос (хватит для минта TUSE и комиссий)

---

## 2. BSC Testnet — USDT (BEP-20)

### 2.1 Добавить сеть в Trust Wallet / MetaMask

| Параметр | Значение |
|----------|----------|
| Network Name | BSC Testnet |
| RPC URL | `https://data-seed-prebsc-1-s1.binance.org:8545/` |
| Chain ID | `97` |
| Symbol | tBNB |
| Explorer | `https://testnet.bscscan.com` |

### 2.2 Получить tBNB (для комиссий)

1. Перейти на https://testnet.bnbchain.org/faucet-smart
2. Ввести адрес кошелька
3. Запросить tBNB (до 0.5 BNB каждые 24ч для одного адреса)
4. Дождаться поступления (обычно 1-2 мин)

Альтернативные фаусеты:
- https://testnet.binance.org/faucet-smart
- https://faucet.quicknode.com/binance-smart-chain/bsc-testnet

### 2.3 Получить tUSDT (BEP-20)

**Вариант A: Faucet от разработчиков**
- Перейти на https://testnet.bscscan.com/address/0x... (адрес USDT на тестнете)
- Вкладка "Contract" → "Write Contract" → `mint`
- Вызвать `mint` с нужным количеством

**Вариант B: PancakeSwap Testnet**
- Подключиться к PancakeSwap Testnet: https://pancake.kiemtienonline360.com/
- Обменять tBNB на tUSDT

**Вариант C: USDT Faucet (если активен)**
- https://www.livecoinwatch.com/tools/faucet

### 2.4 Контракты USDT на BSC Testnet

```json
{
  "USDT": "0x...",  // уточнить актуальный адрес
  "USDC": "0x..."   // уточнить актуальный адрес
}
```

---

## 3. Polygon Amoy Testnet — USDC (PoS)

### 3.1 Добавить сеть

| Параметр | Значение |
|----------|----------|
| Network Name | Polygon Amoy |
| RPC URL | `https://rpc-amoy.polygon.technology/` |
| Chain ID | `80002` |
| Symbol | MATIC |
| Explorer | `https://amoy.polygonscan.com` |

### 3.2 Получить tMATIC (для комиссий)

1. Перейти на https://faucet.polygon.technology/
2. Выбрать "Amoy" (или "Mumbai" — зависит от доступности)
3. Ввести адрес кошелька
4. Запросить tMATIC (до 0.2 MATIC за запрос)

Альтернативные фаусеты:
- https://www.alchemy.com/faucets/polygon-mumbai (Mumbai)
- https://faucet.quicknode.com/polygon/amoy-testnet (Amoy)
- https://mumbaifaucet.com/ (Mumbai)

### 3.3 Получить tUSDC (PoS)

**Вариант A: Faucet**
- https://faucet.circle.com/ — официальный USDC Faucet от Circle
- Поддерживает Ethereum Sepolia, Arbitrum Sepolia, и другие

**Вариант B: QuickSwap Testnet**
- Обменять tMATIC на tUSDC на децентрализованной бирже

**Вариант C: Mint самостоятельно**
- Найти USDC контракт на Amoy через Polygonscan
- Вызвать `mint` (если контракт позволяет)

### 3.4 Контракты USDC на Polygon Amoy

```json
{
  "USDC": "0x41e94eb019c0762f9bfbff2608f0cfe6381c5e33"  // Circle Testnet USDC
}
```

---

## 4. Маппинг сетей и токенов

| Сеть | Chain ID | Токен | Адрес контракта (testnet) | Статус |
|------|----------|-------|--------------------------|--------|
| Ergo Testnet | — | TUSE | `7384d8f0...` (Token ID) | ⏳ (эксплорер не работает) |
| BSC Testnet | 97 | USDT | TBD | 🔜 Phase 2 |
| Polygon Amoy | 80002 | USDC | TBD | 🔜 Phase 2 |

---

## 5. Проверка баланса через API

### Ergo (testnet)
```bash
curl https://api-testnet.ergoplatform.com/api/v1/addresses/{address}/balance/confirmed
```

### BSC Testnet (USDT)
```bash
# Balance of USDT for address
curl -X POST https://data-seed-prebsc-1-s1.binance.org:8545/ \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_call","params":[{"to":"0x...USDT...","data":"0x70a08231000000000000000000000000{YOUR_ADDRESS}"},"latest"],"id":1}'
```

### Polygon Amoy
```bash
curl -X POST https://rpc-amoy.polygon.technology/ \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_getBalance","params":["0x{YOUR_ADDRESS}","latest"],"id":1}'
```

---

## 6. Полный тестовый сценарий

```
1. Установить Nautilus (Ergo Testnet) + Trust Wallet (BSC/Polygon Testnet)
2. Получить tERG через фаусет Ergo
3. Получить tBNB через фаусет BSC
4. Получить tMATIC через фаусет Polygon
5. Получить tUSDT на BSC (mint/swap)
6. Получить tUSDC на Polygon (mint/swap)
7. Создать листинг на Mahadex с ценой $10 USD
8. Проверить оплату через USE (если TUSE заминен)
9. Проверить оплату через USDT (BSC Testnet)
10. Проверить оплату через USDC (Polygon Amoy)
```

---

## 7. Полезные ссылки

| Ресурс | URL |
|--------|-----|
| Nautilus Wallet | https://nautiluswallet.io/ |
| Trust Wallet | https://trustwallet.com/ |
| WalletConnect | https://cloud.walletconnect.com/ |
| BSC Faucet | https://testnet.bnbchain.org/faucet-smart |
| Polygon Faucet | https://faucet.polygon.technology/ |
| Circle USDC Faucet | https://faucet.circle.com/ |
| BSCScan Testnet | https://testnet.bscscan.com |
| PolygonScan Amoy | https://amoy.polygonscan.com |
| Ergo Testnet Faucet | https://testnet.ergoplatform.org/faucet |
| Ergo Testnet Explorer | https://testnet.ergoplatform.com |
