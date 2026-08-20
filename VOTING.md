# Voting Module — Generic On-Chain / Off-Chain DAO для Mahadex

## 1. Overview

Модуль голосований, пригодный для любых целей:
- Одобрение медиаторов
- Распределение средств на обслуживание/рекламу
- Изменение параметров платформы (feeBp, mediatorFeeBp)
- Разрешение спорных вопросов сообществом

Голосование реализовано как **подпись сообщения** кошельком (EIP-712 для EVM, EIP-44 для Ergo).
Вес голоса рассчитывается по одному из трёх режимов в зависимости от типа голосования.

---

## 2. Architecture

```
Поток создания голосования:
  POST /api/votes ← creator_address, purpose, mode, title, options[], start_at, end_at
    → Сервер создаёт запись в votes + vote_options
    → Статус: active

Поток голосования:
  GET /api/votes/:id → список опций, статус, метаданные
  POST /api/votes/:id/cast ← option_id, signature
    → Сервер:
        1. Проверяет JWT (authStore)
        2. Проверяет eligibility (зависит от mode)
        3. Рассчитывает weight (зависит от mode)
        4. Верифицирует signature
        5. Записывает голос (UNIQUE vote_id + voter_address)
    → Голос учтён

Финализация:
  CRON / ручной триггер:
    → UPDATE votes SET status='closed', result = tally
    → Если purpose='mediator_approval' и approved → mediator_applications.status='approved'
```

---

## 3. Database Schema

### `votes` — голосования

| Колонка | Тип | Описание |
|---------|-----|----------|
| `id` | UUID PK | `gen_random_uuid()` |
| `title` | TEXT | Заголовок голосования |
| `description` | TEXT | Подробное описание |
| `purpose` | TEXT | Цель: `'mediator_approval'`, `'fund_allocation'`, `'platform_param'`, `'general'` |
| `mode` | TEXT | Режим расчёта веса: `'peer_review'`, `'deal_weighted'`, `'hybrid'` |
| `creator_address` | TEXT | Кто создал |
| `start_at` | BIGINT | epoch ms |
| `end_at` | BIGINT | epoch ms |
| `status` | TEXT | `'active'`, `'closed'`, `'cancelled'` |
| `metadata` | JSONB | Гибкие данные: `{ target_address, fund_amount, param_name, param_value, ... }` |
| `result` | JSONB | Итоговый подсчёт: `{ option_id: { votes, weight }, total_weight, turnout }` |
| `created_at` | BIGINT | |

### `vote_options` — варианты для голосования

| Колонка | Тип | Описание |
|---------|-----|----------|
| `id` | UUID PK | |
| `vote_id` | UUID FK → votes | |
| `label` | TEXT | Краткое название (напр. "Approve", "Reject", "Send 1000 USE to addr") |
| `description` | TEXT | Подробности |
| `target_address` | TEXT | Опционально: адрес, за который голосуют (для mediator_approval) |

### `votes_cast` — отданные голоса

| Колонка | Тип | Описание |
|---------|-----|----------|
| `id` | UUID PK | |
| `vote_id` | UUID FK → votes | |
| `option_id` | UUID FK → vote_options | |
| `voter_address` | TEXT | |
| `weight` | NUMERIC(20,6) | Вес голоса, рассчитанный сервером по `mode` |
| `signature` | TEXT | Подпись сообщения для верификации |
| `created_at` | BIGINT | |

UNIQUE(`vote_id`, `voter_address`) — один голос на человека.

### `mediator_applications` — заявки медиаторов

| Колонка | Тип | Описание |
|---------|-----|----------|
| `id` | UUID PK | |
| `applicant_address` | TEXT | Адрес подавшего |
| `name` | TEXT | Имя / псевдоним |
| `bio` | TEXT | Краткая биография |
| `description` | TEXT | Почему хочет стать медиатором, опыт, компетенции |
| `passport_images` | JSONB | Массив URL/IPFS CID скан-копий паспорта |
| `bond_tx_id` | TEXT | ID транзакции стейка USE |
| `bond_amount` | TEXT | Сумма стейка |
| `status` | TEXT | `'pending'`, `'voting'`, `'approved'`, `'rejected'` |
| `vote_id` | UUID FK → votes | Созданное голосование |
| `created_at` | BIGINT | |
| `resolved_at` | BIGINT | |

---

## 4. Vote Modes — три режима

### 4.1 `peer_review` — медиаторы голосуют за медиаторов

```
Принцип:
  Каждый существующий Approved медиатор имеет 1 голос
  Новичок подаёт заявку → создаётся голосование (mode=peer_review)
  Медиаторы голосуют Approve / Reject
  Порог: > 50% голосов "за" от общего числа медиаторов

Eligibility:
  SELECT 1 FROM mediator_applications
  WHERE applicant_address = $voter AND status = 'approved'

Weight: 1 (один медиатор = один голос)

Когда использовать:
  - Модерация комьюнити (медиаторы, арбитры)
  - Маленькое доверенное комьюнити
```

### 4.2 `deal_weighted` — голосование участниками сделок

```
Принцип:
  Любой пользователь с ≥ 1 завершённой сделкой может голосовать
  Вес = количество успешных сделок (status=confirmed)

Eligibility:
  SELECT COUNT(*) as deals FROM sales
  WHERE (buyer_address = $voter OR seller_address = $voter)
    AND status = 'confirmed'
  HAVING deals >= 1

Weight:
  SELECT COUNT(*) as weight FROM sales
  WHERE (buyer_address = $voter OR seller_address = $voter)
    AND status = 'confirmed'

Когда использовать:
  - Распределение средств (каждый, кто торговал, имеет право голоса)
  - Выбор направления развития платформы
```

### 4.3 `hybrid` — сделки × рейтинг

```
Принцип:
  Вес = успешные сделки × средний рейтинг (reviews)
  Чем больше сделок и выше рейтинг — тем выше вес
  Защита от накрутки: рейтинг от других пользователей

Eligibility:
  WITH stats AS (
    SELECT COUNT(*) as deals FROM sales s
    WHERE (s.buyer_address = $voter OR s.seller_address = $voter)
      AND s.status = 'confirmed'
  )
  SELECT deals FROM stats WHERE deals >= 1

Weight:
  WITH stats AS (
    SELECT COUNT(*) as deals,
           COALESCE(AVG(r.rating), 5.0) as avg_rating
    FROM sales s
    LEFT JOIN reviews r ON r.seller_address = s.seller_address
    WHERE (s.buyer_address = $voter OR s.seller_address = $voter)
      AND s.status = 'confirmed'
  )
  SELECT deals * avg_rating as weight FROM stats

Когда использовать:
  - Ключевые решения платформы (изменение комиссий, распределение бюджета)
  - Требуется максимальная взвешенность
```

---

## 5. API Endpoints

### Votes

| Method | Path | Auth | Описание |
|--------|------|------|----------|
| `POST` | `/api/votes` | Yes | Создать голосование |
| `GET` | `/api/votes` | No | Список голосований (query: purpose, mode, status) |
| `GET` | `/api/votes/:id` | No | Детали + опции + текущие результаты |
| `POST` | `/api/votes/:id/cast` | Yes | Проголосовать |
| `GET` | `/api/votes/:id/results` | No | Итоговые результаты (только closed) |
| `POST` | `/api/votes/:id/close` | Auth* | Финализировать голосование (creator или CRON) |

### Mediator Applications

| Method | Path | Auth | Описание |
|--------|------|------|----------|
| `POST` | `/api/mediators/apply` | Yes | Подать заявку (multipart: name, bio, description, passport_images[], bond_tx_id) |
| `GET` | `/api/mediators/applications` | No | Список заявок (query: status) |
| `GET` | `/api/mediators/applications/:id` | No | Детали заявки |
| `GET` | `/api/mediators/approved` | No | Список одобренных медиаторов |
| `GET` | `/api/mediators/check-eligibility` | Yes | Проверить eligibility пользователя для голосования (mode) |

---

## 6. Frontend Components

```
src/pages/
  Mediators.tsx        — Страница медиаторов (список + заявка)
  Votes.tsx            — Страница голосований (все active)

src/components/
  MediatorApplyForm.tsx — Форма подачи заявки (имя, био, паспорт, описание)
  MediatorCard.tsx      — Карточка медиатора
  VoteCard.tsx          — Карточка голосования (заголовок, опции, прогресс)
  VotingPanel.tsx       — Панель голосования (выбор опции + подпись)
  VoteResults.tsx       — Итоги голосования (бар / таблица)
```

---

## 7. Example Flow — Mediator Approval

```
1. User → /mediators → "Apply as Mediator"
   → MediatorApplyForm.tsx
   → POST /api/mediators/apply (multipart)
   → Заявка создана, статус: pending

2. Админ / CRON проверяет стейк и валидность документов
   → UPDATE mediator_applications SET status = 'voting'
   → POST /api/votes
     { purpose: 'mediator_approval', mode: 'peer_review', options: ['Approve', 'Reject'] }

3. Медиаторы → /votes → VoteCard
   → Выбирают Approve/Reject
   → POST /api/votes/:id/cast { option_id, signature }

4. CRON / ручная финализация
   → POST /api/votes/:id/close
   → Если approved → mediator_applications.status = 'approved'
   → Адрес медиатора доступен для listings.accepted_mediators

5. Создатель листинга выбирает медиатора из списка approved
```

---

## 8. Example Flow — Fund Allocation

```
1.   Любой пользователь создаёт голосование:
     POST /api/votes
     { purpose: 'fund_allocation', mode: 'hybrid',
       title: 'Allocate 5000 USE for marketing',
       options: [
         { label: 'Telegram ads', target_address: '...' },
         { label: 'Twitter campaign' },
         { label: 'Community events' }
       ],
       metadata: { fund_amount: '5000', fund_token: 'USE' }
     }

2.   Пользователи с опытом сделок голосуют (weight = deals × rating)

3.   По закрытию — option с наибольшим weight считается выбранной
     → Средства переводятся (вручную или через мультисиг)
```

---

## 9. Security Considerations

- **Подпись**: каждый голос верифицируется по `signature`. Подделать голос без доступа к кошельку нельзя.
- **Double-vote**: UNIQUE(`vote_id`, `voter_address`) в БД.
- **Weight integrity**: вес рассчитывается **сервером** из `sales` + `reviews`, а не берётся из тела запроса.
- **Eligibility**: проверяется на сервере по таблицам `sales` / `mediator_applications`.
- **Passport images**: хранятся как IPFS CIDs (через Pinata), исключая хранение чувствительных данных на сервере.

---

## 10. Integration with Existing Architecture

- **Auth**: используется существующий JWT (`authStore`) — Ergo (EIP-44) и EVM (`personal_sign`).
- **Signature for votes**: для Ergo — `sign_data(address, votePayload)`, для EVM — `personal_sign`.
- **DB**: таблицы `votes`, `vote_options`, `votes_cast`, `mediator_applications` — те же PostgreSQL.
- **File upload**: используется существующий `pinata.ts` для IPFS.
- **USE stake**: верифицируется через `/api/ergo/balance/:address` (Ergo Explorer proxy).
- **Escrow contract**: выбор медиатора из `accepted_mediators` уже реализован.
