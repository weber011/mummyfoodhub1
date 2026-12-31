# Deploy `mummyfood-admin-backend` on Render

## 1. Create Render Web Service
1. Push your repository to GitHub (`.env`, `.env.local`, and `firebase-service-account.json` are gitignored).
2. On [Render Dashboard](https://dashboard.render.com/), click **New + -> Web Service** and connect your GitHub repo.
3. Configure service settings:
   - **Name:** `mummyfood-admin-backend`
   - **Region:** `Singapore` (closest to Noida & Mumbai Neon region)
   - **Root Directory:** `mummyfood-admin-backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm run render:build`
   - **Start Command:** `npm run render:start`
   - **Health Check Path:** `/health`
   - **Instance Type:** `Starter` recommended so the 3-second Redis sync worker & instant FCM order alerts never sleep. *(On Free plan, Render spins down after 15 min idle unless kept awake.)*

## 2. Environment Variables (Render -> Environment)
Copy values securely from your local gitignored `mummyfood-admin-backend/.env`, `.env.local`, and `firebase-service-account.json`:

- `NODE_ENV` = `production`
- `ALLOWED_ORIGINS` = `https://www.mummyfoodhub.online,https://mummyfoodhub.online`
- `WEBSITE_BASE_URL` = `https://www.mummyfoodhub.online`
- `DATABASE_URL` = *(from `.env.local`)*
- `UPSTASH_REDIS_REST_URL` = *(from `.env`)*
- `UPSTASH_REDIS_READONLY_TOKEN` = *(Read-Only Upstash token from `.env`)*
- `REDIS_POLL_INTERVAL_MS` = `3000`
- `ENABLE_EMBEDDED_WORKER` = `true`
- `ADMIN_USERNAME` = `mummyfoodhubnoida`
- `ADMIN_INITIAL_PASSWORD` = *(your admin password)*
- `JWT_SECRET` = *(from `.env`)*
- `JWT_REFRESH_SECRET` = *(from `.env`)*
- `WEBSITE_ADMIN_USER` = `mummyfoodhubnoida`
- `WEBSITE_ADMIN_PASS` = *(your website admin password)*
- `FIREBASE_SERVICE_ACCOUNT` = *(paste the full single-line JSON from `firebase-service-account.json`)*
- `KITCHEN_LAT` = `28.5357`
- `KITCHEN_LNG` = `77.3926`
- `KITCHEN_LABEL` = `Sector 106, Noida, UP`
- `DEFAULT_REPEAT_ALERT_INTERVAL_SEC` = `8`

## 3. Verify After Deploy
Open `https://<your-render-service>.onrender.com/health` and confirm:
```json
{
  "status": "ok",
  "postgres": "connected",
  "redisWorkerConfigured": true,
  "fcmConfigured": true
}
```
Then send your Render HTTPS URL back so the final signed Android release APK can be compiled with it baked in.
