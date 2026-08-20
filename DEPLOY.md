# Mahadex — Deploy Guide (PostgreSQL + Patroni + pgBouncer + Nginx)

## Architecture

```
Браузер → Nginx (:443)
              ├── /api/* → proxy_pass → localhost:4000 (Node.js)
              └── /*     → serve /var/www/mahadex/dist (SPA статика)

Node.js → pgBouncer (:6432) → PostgreSQL (primary, via Patroni)
                              └── Read replica(s) (via pgBouncer read-only порт 6433)
```

## Требования

- Ubuntu 22.04+
- Node.js 20+
- PostgreSQL 16+
- Nginx
- Patroni 4.x (для HA кластера)
- pgBouncer 1.22+

---

## 1. PostgreSQL

### 1.1 Установка PostgreSQL

```bash
sudo apt update
sudo apt install -y postgresql postgresql-contrib
sudo systemctl start postgresql
sudo systemctl enable postgresql
echo "127.0.0.1 localhost" | sudo tee -a /etc/hosts
```

### 1.2 Создание БД и пользователя

```bash
sudo -u postgres psql
```

```sql
CREATE USER mahadex WITH PASSWORD 'your-strong-password';
CREATE DATABASE mahadex OWNER mahadex;
GRANT ALL PRIVILEGES ON DATABASE mahadex TO mahadex;
\c mahadex
GRANT ALL ON SCHEMA public TO mahadex;
\q
```

Проверка:

```bash
PGPASSWORD='your-strong-password' psql -U mahadex -d mahadex -h localhost -c "SELECT 1"
```

### 1.3 pg_hba.conf (разрешить MD5 для приложения)

```bash
sudo nano /etc/postgresql/16/main/pg_hba.conf
```

Добавьте строку:

```
host    mahadex         mahadex         127.0.0.1/32            scram-sha-256
host    mahadex         mahadex         10.0.0.0/8              scram-sha-256
```

Перезапуск:

```bash
sudo systemctl restart postgresql
```

## 2. pgBouncer

### 2.1 Установка

```bash
sudo apt install -y pgbouncer
```

### 2.2 Конфигурация — `/etc/pgbouncer/pgbouncer.ini`

```ini
[databases]
mahadex = host=127.0.0.1 port=5432 dbname=mahadex

[pgbouncer]
listen_addr = 127.0.0.1
listen_port = 6432
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt
pool_mode = transaction
default_pool_size = 20
max_client_conn = 100
```

### 2.3 Файл пользователей — `/etc/pgbouncer/userlist.txt`

```
"mahadex" "your-strong-password"
```

### 2.4 Запуск

```bash
sudo systemctl restart pgbouncer
sudo systemctl enable pgbouncer
```

### 2.5 Read-only порт (опционально, для replica)

Добавьте второй listen_port в конфиг:

```ini
[databases]
mahadex = host=127.0.0.1 port=5432 dbname=mahadex

mahadex_ro = host=127.0.0.1 port=5433 dbname=mahadex

[pgbouncer]
listen_addr = 127.0.0.1
listen_port = 6432
auth_type = scram-sha-256
auth_file = /etc/pgbouncer/userlist.txt
pool_mode = transaction
default_pool_size = 20
max_client_conn = 100
```

В коде приложения: `DATABASE_URL=postgres://mahadex:pass@127.0.0.1:6432/mahadex` (write) и отдельный пул на порт 6433 (read-only).

## 3. Patroni (HA кластер)

### 3.1 Установка

```bash
sudo apt install -y python3-pip etcd
pip3 install patroni[etcd]
```

### 3.2 Конфигурация — `/etc/patroni/patroni.yml`

```yaml
scope: mahadex
namespace: /db/
name: pg-node1

restapi:
  listen: 127.0.0.1:8008
  connect_address: 127.0.0.1:8008

etcd:
  host: 127.0.0.1:2379

bootstrap:
  dcs:
    ttl: 30
    loop_wait: 10
    retry_timeout: 10
    maximum_lag_on_failover: 1048576
    postgresql:
      use_pg_rewind: true
      parameters:
        max_connections: 100

  initdb:
  - auth: scram-sha-256
  - encoding: UTF8

  pg_hba:
  - host all all 127.0.0.1/32 scram-sha-256
  - host all all 10.0.0.0/8 scram-sha-256

postgresql:
  listen: 127.0.0.1:5432
  connect_address: 127.0.0.1:5432
  data_dir: /var/lib/postgresql/16/main
  bin_dir: /usr/lib/postgresql/16/bin
  authentication:
    superuser:
      password: 'your-superuser-password'
    replication:
      password: 'your-replication-password'
```

### 3.3 Запуск (на всех нодах)

```bash
sudo systemctl start etcd
sudo systemctl start patroni
sudo systemctl enable patroni
```

Приложение подключается через pgBouncer (порт 6432). Patroni управляет виртуальным IP или DNS, куда pgBouncer смотрит как на `host=...`.

## 4. Клонирование и установка приложения

```bash
git clone https://github.com/your-org/mahadex.git /var/www/mahadex
cd /var/www/mahadex

# Фронтенд
npm install

# Бекенд
cd server
npm install
cd ..
```

## 5. Сборка фронтенда

```bash
npm run build
```

Результат — папка `dist/` со статическими файлами.

## 6. Конфиг nginx

```nginx
server {
    listen 80;
    server_name your-domain.com;

    root /var/www/mahadex/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
}
```

Активация:

```bash
sudo ln -s /etc/nginx/sites-available/mahadex /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

## 7. SSL (рекомендуется)

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

## 8. Бекенд — systemd сервис

Создайте `/etc/systemd/system/mahadex-api.service`:

```ini
[Unit]
Description=Mahadex API backend
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/mahadex/server
ExecStart=/usr/bin/node /var/www/mahadex/server/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
Environment=PORT=4000
Environment=DATABASE_URL=postgresql://mahadex:your-strong-password@127.0.0.1:6432/mahadex

[Install]
WantedBy=multi-user.target
```

Запуск:

```bash
sudo systemctl daemon-reload
sudo systemctl enable mahadex-api
sudo systemctl start mahadex-api
sudo systemctl status mahadex-api
```

Логи:

```bash
sudo journalctl -u mahadex-api -f
```

## 9. Полный деплой (одной командой)

```bash
cd /var/www/mahadex
git pull origin main
npm install
cd server && npm install && cd ..
npm run build
sudo systemctl restart mahadex-api
sudo systemctl reload nginx
```

## 10. Миграция с JSON на PostgreSQL

Если ранее данные хранились в `server/data/*.json`, перенесите их:

```bash
cd /var/www/mahadex/server
node -e "
import { readFile } from 'node:fs/promises';
import pg from 'pg';
const { Pool } = pg;

async function migrate() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  for (const table of ['listings', 'sales', 'messages', 'reviews']) {
    const path = './data/' + table + '.json';
    const raw = await readFile(path, 'utf-8').catch(() => null);
    if (!raw) continue;
    const items = JSON.parse(raw);
    for (const item of items) {
      // transform camelCase to snake_case...
      await pool.query('INSERT INTO ' + table + ' SELECT * FROM json_populate_record(NULL::' + table + ', $1) ON CONFLICT DO NOTHING', [item]);
    }
    console.log('Migrated ' + items.length + ' ' + table);
  }
  await pool.end();
}

migrate().catch(console.error);
"
```


11. pgadmin install
# Установка
curl -fsS https://www.pgadmin.org/static/packages_pgadmin_org.pub | sudo gpg --dearmor -o /usr/share/keyrings/pgadmin.gpg
sudo sh -c 'echo "deb [signed-by=/usr/share/keyrings/pgadmin.gpg] https://ftp.postgresql.org/pub/pgadmin/pgadmin4/apt/$(lsb_release -cs) pgadmin4 main" > /etc/apt/sources.list.d/pgadmin4.list'
sudo apt update


sudo apt install pgadmin4-web
sudo /usr/pgadmin4/bin/setup-web.sh


sed -i 's/Listen 80/Listen 5050/' /etc/apache2/ports.conf

# В дефолтном виртуалхосте тоже
sed -i 's/<VirtualHost \*:80>/<VirtualHost *:5050>/' /etc/apache2/sites-available/000-default.conf

# Запустить
systemctl restart apache2


ip:5050/pgadmin4


Servers-server-базы данных-mahadex-схемы-public-таблицы