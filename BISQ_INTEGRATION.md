# Bisq Integration — Analysis for Mahadex Architecture

## Что такое Bisq

**Bisq** — децентрализованный P2P Bitcoin-обменник (desktop-приложение на Java, AGPLv3). Ключевые элементы:

| Компонент | Описание |
|-----------|----------|
| **P2P network** | Полностью peer-to-peer через Tor, без центральных серверов |
| **Trade protocol** | 2-of-2 multisig escrow (ранее 2-of-3) + security deposits |
| **3-layer dispute** | Trader chat → Mediation → Arbitration |
| **DAO** | Governance + funding через BSQ token (на Bitcoin) |
| **BSQ** | Colored coin на Bitcoin. Fee discount, стейк медиаторов, голосование |
| **Bonded roles** | Mediator / Arbitrator — стейкают BSQ, слэшатся при нарушении |
| **Burningmen** | Механизм арбитража: funds → DAO → arbitrator reimburses из DAO |

---

## 5 вариантов интеграции

### Вариант A — Заимствовать dispute resolution модель Bisq

```
Bisq:                     Mahadex:
  Trader chat               ChatBox (уже есть)
  Mediation                 Mediator из approved списка (уже есть)
  Arbitration               DAO голосование / arbitrator роль

Что даёт Bisq:
  - 3-layer resolution с эскалацией
  - Time-locked payout tx (как delayed signing, но для dispute)
  - Arbitrator reimburses from DAO (а не из своих средств)

Изменения в Mahadex:
  - Добавить time-locked payout tx в escrow контракт
  - Роль arbitrator (выше медиатора, DAO-выбор)
  - DAO reimbursement: arbitrator тратит свои USE, подаёт запрос в DAO

Сложность: Средняя. Меняем escrow контракт + DB + UI
```

### Вариант B — BSQ-style bonding для медиаторов (USE stake)

```
Bisq:                     Mahadex:
  BSQ bond 10,000 BSQ       USE bond (сумма TBD)
  Bond lock в DAO            Bond lock в escrow-контракте
  Слэш при нарушении         Слэш — голосование медиаторов

Что уже есть:
  - MediatorApplyForm.tsx (заявка с passport + description)
  - VOTING.md (peer_review / deal_weighted / hybrid)
  - bond_tx_id в mediator_applications

Что добавить:
  - Смарт-контракт для lock USE bond (ErgoScript)
  - DAO-слэш (голосование медиаторов)
  - Автоматический возврат bond при approved/rejected

Сложность: Низкая. Стейк уже спроектирован, нужен контракт
```

### Вариант C — Haveno-style форк Bisq для Ergo

```
Haveno = Monero-based fork Bisq
         ↓
Mahadex = Ergo-based fork Bisq?

Что это даёт:
  - Готовый P2P trading protocol (от Bisq)
  - Готовый DAO (Bisq DAO модель)
  - Готовую dispute resolution
  - Возможность торговать USE/BTC/ERG напрямую P2P

Но:
  - Bisq на Java (desktop). Не browser-based.
  - Переписывать Bisq на ErgoScript + React — огромная работа
  - Mahadex — RWA marketplace, а не pure exchange

Сложность: Очень высокая. Практически rewrite Bisq
```

### Вариант D — Burningman arbitration (time-locked + DAO reimbursement)

```
Bisq:
  При dispute → time-locked tx发送 все funds → Burningman (DAO)
  Arbitrator решает кто прав → reimburses победителя из своих средств
  DAO выпускает BSQ для arbitrator как reimbursement

Mahadex:
  При dispute → escrow box истекает → funds распределяются
  Mediator не может принудительно двигать funds (2-of-2 escrow уже есть)
  Решение: arbitrator получает право подписи от DAO

  Flow:
    1. Dispute → escrow state=Disputed
    2. Mediator не смог решить → Arbitration
    3. Arbitrator голосует через DAO (peer_review среди mediators)
    4. DAO подписывает payout tx (мультисиг одобренных медиаторов)
    5. Funds идут победителю

Сложность: Высокая. Меняется escrow контракт (+ DAO-подпись)
```

### Вариант E — Протокол Bisq Easy как альтернатива (рекомендуемый для MVP)

```
Bisq Easy:
  - Нет multisig, нет security deposit
  - Buyer платит first → Seller release
  - Репутация + trade limit вместо залогов
  - Проще, быстрее, но выше риск

Применение в Mahadex:
  - Для мелких сделок (< 50 USE) — не требовать escrow
  - Репутация продавца (reviews) как гарантия
  - Trade limit растёт с количеством успешных сделок
  - Mediator только при dispute (после факта)

Изменения:
  - Новый статус sale: 'direct' (без escrow)
  - PaymentSelector: опция "Fast: pay direct" vs "Escrow: lock funds"
  - Trade limit = f(confirmedSales × avgRating)

Сложность: Низкая. Менеджмент статусов + UI
```

---

## Comparison

| Вариант | Сложность | Влияние на смарт-контракты | Изменения UI/UX | DAO integration |
|---------|-----------|---------------------------|-----------------|-----------------|
| A. Dispute model | Средняя | Escrow + time-lock tx | Mediation UI | Частично |
| B. BSQ bonding | Низкая | Bond contract | Через MediatorApplyForm | Да (vote) |
| C. Full fork | Очень высокая | Весь Bisq protocol | Desktop app | Да |
| D. Burningman | Высокая | Escrow + DAO multisig | Arbitrator UI | Да (peer_review) |
| E. Bisq Easy | **Низкая** | Нет | PaymentSelector option | Нет (через репутацию) |

---

## Рекомендация

**Start with B + E параллельно:**

1. **Вариант B** — доработать стейк USE для медиаторов (контракт lock + слэш). Это уже заложено в `VOTING.md` и `MediatorApplyForm.tsx`.
2. **Вариант E** — добавить "Fast Pay" опцию для мелких сделок без escrow, используя репутацию (reviews) как защиту. Минимум кода, максимум UX.

**Потом A + D** когда понадобится полноценная dispute resolution с арбитражом.

**C** — только если задачи кардинально поменяются (с RWA marketplace на pure exchange).