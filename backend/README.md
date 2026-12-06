# Daira v2 — API (PocketBase on Fly.io)

One Go binary — PocketBase **0.40.6** (pinned + checksum-verified in the `Dockerfile`) — is the
database (SQLite), auth, file storage and admin UI. The cooperative rules from v1 `domain.js`
are ported to `pb_hooks/lib/daira.js`.

| Path | What it is |
|---|---|
| `pb_migrations/1790000000_daira_schema.js` | All collections from `DATA-MODEL.md` + per-record API rules (tenant isolation) |
| `pb_migrations/1790000001_daira_settings.js` | Rate limits, daily backups, Fly client-IP header |
| `pb_migrations/1790000002_daira_seed.js` | Platform admin + demo tenant **T001 Coopérative Tafoukt** (skip with `DAIRA_SEED_DEMO=0`) |
| `pb_hooks/lib/daira.js` | Domain layer: RBAC, grade table, intake, BOM runs, sales, dividends, Art. 69, passport, export |
| `pb_hooks/daira_routes.pb.js` | Transactional domain routes (`/api/daira/*`), `/health`, public passport |
| `pb_hooks/daira_console.pb.js` | Platform console (super_admin): approve/reject requests, credentials, demo reset, import |
| `pb_hooks/daira_guards.pb.js` | Append-only ledgers, CIN / ICE / MA-phone validations, forced `pending` on new requests |
| `scripts/smoke-test.mjs` | 45 end-to-end checks (isolation, idempotency, negative stock, passport, dividends…) |

## Run locally
```powershell
# one-time: get the pinned binary into backend/.bin (gitignored)
gh release download v0.40.6 -R pocketbase/pocketbase -p "pocketbase_0.40.6_windows_amd64.zip" -D backend/.bin
Expand-Archive backend/.bin/pocketbase_0.40.6_windows_amd64.zip backend/.bin -Force
backend/.bin/pocketbase.exe serve --dir=backend/pb_data --hooksDir=backend/pb_hooks --migrationsDir=backend/pb_migrations --http=127.0.0.1:8090
node backend/scripts/smoke-test.mjs http://127.0.0.1:8090
```
Demo logins: cooperative `T001` / `123456` (manager), `T001-sup` / `123456` (supervisor),
platform console `admin` / `DAIRA_ADMIN_PASSWORD` (required: with no value the first start aborts,
there is no fallback password).

## API
- Plain CRUD: standard `/api/collections/{name}/records` — the API rules allow a user to see and
  write **only their own cooperative's** records (another tenant's id → 404). Ledgers, batches,
  runs, lots, sales, dividend campaigns and counters have **no** client write rule.
- Domain routes (one DB transaction each; errors as `{ "error": { "code", "message" } }`):
  `POST /api/daira/intake` · `POST /api/daira/runs` · `POST /api/daira/sales` (idempotent; `409 STOCK_INSUFFICIENT`)
  · `POST /api/daira/sales/{id}/sync-ack` · `POST /api/daira/inventory/adjust` · `GET /api/daira/inventory`
  · `POST /api/daira/dividends` · `POST /api/daira/dividends/{id}/confirm|cancel` · `POST /api/daira/surplus69`
  · `GET /api/daira/finance/summary?year=` · `POST /api/daira/votes/{id}/cast|close`
  · `POST /api/daira/purchase-orders/{id}/receive` · `GET /api/daira/export` · `GET /api/daira/me`
- Public, no login: `GET /api/daira/passport/{lotCode}` → payload + HMAC-SHA256 `sig`;
  `?sig=…` answers `verified: true|false`. `GET /health` → `{ status, db }`.
- Console (super_admin): `GET /api/daira/console/tenants` · `POST /api/daira/console/requests/{id}/approve|reject`
  · `POST /api/daira/console/tenants/{id}/status` · `POST /api/daira/console/users/{id}/reset-password`
  · `POST /api/daira/console/demo-reset` · `POST /api/daira/console/import`.
- Onboarding stays moderated: the public can only **create** an `access_requests` row (rate-limited,
  forced to `pending`); only the platform owner can approve it, which provisions the tenant.

## Deploy (Fly.io, app `daira-api`, region `fra`)
```powershell
cd backend
flyctl apps create daira-api --org <same org as research-hub-api>
flyctl volumes create pb_data --app daira-api --region fra --size 1
copy .env.example .env   # fill in values; .env is gitignored
powershell -File scripts/set-fly-secrets.ps1
flyctl deploy
```
Cost: one `shared-cpu-1x` 256 MB machine that stops when idle + a 1 GB volume — well under the
Free Plan's $5/month credit together with Research Hub.

## Operations
- **Health:** `GET /health` (also used by the Fly health check).
- **Admin UI:** `https://daira-api.fly.dev/_/`. Two superusers, password + emailed code (see `docs/SMTP-MFA.md`).
  `PB_SUPERUSER_*` secrets only create the first superuser on an empty database (migration 1790000005).
- **Backups:** PocketBase zips `pb_data` daily at 03:00 UTC (keeps 7) — *only while the machine is
  running*, since it auto-stops when idle. Fly also snapshots the volume daily (kept 5 days). To keep
  an off-machine copy, run `powershell -File backend/scripts/backup.ps1` (wakes the machine and
  downloads the newest zip to `backend/backups/`, gitignored). Never edit the production SQLite by hand.
- **Rate limits:** 10 auth attempts / min / IP; 3 access requests / 10 min / IP; 60 passport
  lookups / min / IP; 150 API calls / 10 s / IP.
- **Email (SMTP): not configured.** No free sender is set up, so verification / reset emails are off
  and password resets are **owner-assisted**: the platform owner issues a new password from the
  console (`reset-password`), as in v1. Plugging in a free SMTP sender later is a settings change only.
