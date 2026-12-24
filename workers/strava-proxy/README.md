# Peloton Career — Strava OAuth & Upload Proxy

GitHub Pages is static, so Strava's OAuth2 `client_secret` cannot live in the browser app. This zero-dependency Cloudflare Worker keeps the secret server-side and forwards token exchanges, refreshes, and `.FIT` uploads to Strava.

## 5-minute setup (Cloudflare Free Tier)

1. **Create a Strava API application** at https://www.strava.com/settings/api
   - **Authorization Callback Domain:** `jokasaber-create.github.io` (or `localhost` for local testing)
   - Copy your **Client ID** and **Client Secret**.

2. **Deploy the Worker:**
   ```bash
   cd workers/strava-proxy
   npx wrangler login
   npx wrangler secret put STRAVA_CLIENT_ID
   npx wrangler secret put STRAVA_CLIENT_SECRET
   npx wrangler deploy
   ```
   Copy the deployed Worker URL (for example `https://peloton-career-strava-proxy.<subdomain>.workers.dev`).

3. **Connect it in Peloton Career:**
   - Open **Strava** in the game's top bar.
   - Paste your Worker URL under **Strava sync server** and click **Test connection**.
   - Click **Connect with Strava**.

   *(Optional)* You can also bake the URL into builds with `VITE_STRAVA_PROXY_URL=https://... npm run build`.

## Local Express server alternative

If you run `npm start` locally instead of GitHub Pages, `server.js` exposes the exact same `/api/strava/*` routes automatically when you set:

```bash
STRAVA_CLIENT_ID=your_id STRAVA_CLIENT_SECRET=your_secret npm start
```
