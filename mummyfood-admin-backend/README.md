# MummyFood Hub — Phase 2 Admin Backend, PostgreSQL Store & Redis Sync Worker

Production-oriented independent backend and Upstash Redis synchronization service connecting the existing MummyFood Hub website (`https://mummyfoodhub.online`) to the private Android Admin App (`mummyfood-admin-app`).

---

## 1. Inspected Existing Website & Redis Data Structures (Phase A Findings)

| Website Component | Verified Implementation |
|---|---|
| Frontend / Backend | Next.js 16 App Router (`src/app/api/**`) hosted on Vercel |
| Database | Upstash Redis REST (`@upstash/redis`) |
| Order List Index | `orders:all` (`LPUSH` Redis List, newest at index `0`) |
| Order Hash/JSON | `order:<uuid>`, `order_num:<MFH-YYYYMMDD-NNN>`, `orders:user:<userId>` |
| Website Order Statuses | `pending` (legacy `placed`), `confirmed`, `preparing`, `out_for_delivery`, `delivered`, `cancelled` |
| Subscriptions | `subscriptions:all` -> `subscription:<uuid>` (`UserSubscription`), `sub_requests:all` -> `sub_request:<uuid>` |
| Daily Meals & Thali Choices | `meals:date:<YYYY-MM-DD>` -> `meal:<uuid>`, `thali_selections:<YYYY-MM-DD>` -> `thali_selection:<uuid>` |
| Plans & Settings | `siteData` JSON (`subscriptionPlans`), `admin:settings` JSON (`AdminSettings`) |
| Kitchen Origin | `28.5357, 77.3926` (`Sector 106, Noida, UP`, `src/lib/delivery-locations.ts`) |
| Admin Auth on Website | HTTP Basic Auth (`ADMIN_USER` / `ADMIN_PASS`) on `/api/admin/**` and `/api/settings` |

### Near-Real-Time Sync & Limitation Report
- **No `KEYS *` scans:** The independent worker polls `LRANGE orders:all 0 99` every `3000 ms` (`REDIS_POLL_INTERVAL_MS=3000`) using read-only Redis commands (`LRANGE`, `MGET`, `GET`), safely catching all new website orders within 3–5 seconds without modifying or deleting Redis data.
- **Website Status Mapping:** Website supports `pending | confirmed | preparing | out_for_delivery | delivered | cancelled`. Admin `READY` is persisted in PostgreSQL while mapping safely to `preparing` on the website so existing customer tracking stays intact.
- **Delivery Availability Open/Close Gap (Section 12):** The existing website currently enforces slot time cutoffs (`2:00 PM` Lunch, `9:30 PM` Dinner in `src/lib/delivery-timing.ts`) and does **not** yet reject checkout orders based on `admin:settings.deliveryOpen`. Until the minimal 4-file website patch below is approved and deployed, the backend reports `websiteSupportsDeliveryToggle: false` honestly instead of claiming website orders are blocked.

### Minimal Required Website Patch (When Approved)
1. `src/lib/types.ts`: Add `deliveryOpen?: boolean;` to `AdminSettings` and `deliveryOpen: true` to `DEFAULT_ADMIN_SETTINGS`.
2. `src/lib/delivery-timing.ts`: Check `deliveryOpen !== false` in `validateScheduledOrderDelivery` or `src/app/api/orders/route.ts`.
3. `src/app/api/orders/route.ts`: Fetch `getAdminSettings()` and return HTTP `503` if `settings.deliveryOpen === false`.
4. `src/components/shared/CartDrawer.tsx`: Read `deliveryOpen` from `/api/settings` and disable checkout when closed.

---

## 2. Database Schema & Migrations (PostgreSQL + Prisma)

Schema in [`prisma/schema.prisma`](./prisma/schema.prisma) and SQL migration in [`prisma/migrations/0001_init/migration.sql`](./prisma/migrations/0001_init/migration.sql) include:
- `admins`, `admin_sessions` (hashed refresh token rotation & revocation)
- `customers` (indexed on `phone`, `email`, `sector`)
- `orders`, `order_items`, `order_status_history` (indexed on `[status, orderCreatedAt DESC]`, `[sector]`, `[directionFromKitchen]`, `[orderType]`)
- `subscription_plans`, `subscriptions`, `subscription_requests`, `subscription_orders`
- `notifications`, `device_tokens`, `sync_logs`, `business_settings`, `audit_logs`

### Setup & Migration
```bash
cd mummyfood-admin-backend
cp .env.example .env
# Fill DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET, ADMIN_USERNAME, ADMIN_PASSWORD_HASH,
# UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_READONLY_TOKEN, WEBSITE_ADMIN_USER, WEBSITE_ADMIN_PASS, FIREBASE_SERVICE_ACCOUNT
npm install
npx prisma generate
npx prisma migrate deploy
npm run bootstrap:admin
npm run build
npm start
```

---

## 3. Firebase Cloud Messaging Setup
1. Create a Firebase project and add Android app package **`com.mummyfoodhub.admindesk`**.
2. Download `google-services.json` -> place at `mummyfood-admin-app/android/app/google-services.json` (and apply `com.google.gms.google-services` plugin in Android Gradle when building production FCM APK).
3. Generate a Firebase Admin SDK private key JSON and store it in `FIREBASE_SERVICE_ACCOUNT` (or `FIREBASE_SERVICE_ACCOUNT_PATH`) in `mummyfood-admin-backend/.env`.

---

## 4. Database Backup & Restoration
- **Automated Backup (schedule daily via cron/Railway/GitHub Actions):**
  ```bash
  npx tsx src/scripts/backupDb.ts
  ```
  Generates a compressed custom-format dump inside `backups/mummyfood_admin_<timestamp>.dump`.
- **Restore from Backup:**
  ```bash
  npx tsx src/scripts/restoreDb.ts backups/<dump-file>.dump
  ```

---

## 5. API Reference (All Protected via `Authorization: Bearer <JWT>`)
- `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/device-token`
- `GET /api/orders?filter=new|active|completed|all&search=...`, `POST /api/orders/sync`, `GET /api/orders/:id`, `POST /api/orders/:id/accept`, `POST /api/orders/:id/reject`, `PATCH /api/orders/:id/status`
- `GET /api/subscriptions/overview`, `GET /api/subscriptions/daily-orders`, `POST /api/subscriptions/daily-orders/slot-count`, `PATCH /api/subscriptions/daily-orders/:mealId`, `GET /api/subscriptions/:id/deliveries`, `POST /api/subscriptions/requests/:requestId`, `POST /api/subscriptions/offline`, `PATCH /api/subscriptions/:id`, `POST /api/subscriptions/:id/skip`, `POST /api/subscriptions/daily-menu-email`, `PUT /api/subscriptions/plans`
- `GET /api/reports/summary?preset=today|yesterday|week|month|year|custom`, `GET /api/reports/export/excel`, `GET /api/reports/export/pdf`
- `GET /api/settings`, `PATCH /api/settings`, `POST /api/settings/delivery-availability`
- `GET /health`

---

## 6. Security Checklist
- [x] Passwords hashed with `bcryptjs` (cost 12); no public signup; no hardcoded credentials in frontend/APK.
- [x] Short-lived JWT access tokens (15m) + rotated SHA-256 refresh tokens stored in `admin_sessions` with reuse detection.
- [x] Login rate limiting (`12 / 15m`) + 5-failure account lockout (`15m`).
- [x] Mobile JWT tokens stored in Android Keystore via `expo-secure-store`.
- [x] Upstash Redis credentials kept strictly on backend (`UPSTASH_REDIS_READONLY_TOKEN`), never exposed to APK.
- [x] Audit logs recorded for logins, accept/reject/status transitions, delivery availability toggles, and subscription actions.

---

## 7. Tested Integrations & Remaining Production Blockers
### Tested Locally in This Environment
- Backend TypeScript compilation (`tsc --noEmit` & `npm run build`): passed.
- Unit & integration tests (`npm test`): 9/9 passed covering 8-way compass bearing & Haversine distances, unverified coordinate handling, Noida sector normalization, website status mapping, IST range bounds, Excel (`.xlsx`) & PDF (`.pdf`) generation, unauthorized `401` route protection, and read-only Upstash Redis REST command assertions.
- Mobile TypeScript compilation (`npx tsc --noEmit`) & Android native release APK build (`assembleRelease` with `OrderAlertForegroundService`, `OrderAlertFirebaseService`, `OrderAlertModule`, `expo-secure-store`).

### Remaining Blockers Requiring Live Credentials / Physical Device
1. **Live PostgreSQL `DATABASE_URL`:** Local laptop has no running Postgres server or Docker daemon — run `npx prisma migrate deploy` & `npm run bootstrap:admin` against hosted PostgreSQL (Neon / Supabase / Railway).
2. **Live `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_READONLY_TOKEN`:** Not stored in local `.env.local` (hosted on Vercel) — required to verify live order sync in `npm run worker`.
3. **Firebase `google-services.json` & `FIREBASE_SERVICE_ACCOUNT`:** Required for live closed-app FCM push wakeups and real-device notification tests across Foreground / Background / Terminated / Screen Locked / Battery Optimization / DND states.
4. **Hosted Backend HTTPS URL:** Deploy `mummyfood-admin-backend` over HTTPS and set `EXPO_PUBLIC_ADMIN_API_URL` (or enter in the app's Server Setup) + approve the minimal `deliveryOpen` checkout check on the existing website if global delivery pause should block website checkout.
