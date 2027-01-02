# Make VaultChain live (web)

Order matters: database, then API, then web app, then connect them.

## 1. Database (MongoDB Atlas, free tier)
Create a cluster and a database user, allow network access from your host (0.0.0.0/0 if it has no fixed IP),
and copy the connection string. Put `/vaultchain` before the `?` so the database has a name.

## 2. API (Render > New > Web Service)
- Root directory: `backend`
- Build command: `npm ci`
- Start command: `npm start`
- Environment variables:

| Name | Value |
|---|---|
| NODE_ENV | production |
| NODE_VERSION | 22 |
| MONGODB_URI | your Atlas string |
| JWT_SECRET | output of `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| ADMIN_BOOTSTRAP_SECRET | another random value from the same command |
| TRUST_PROXY | 1 |
| CORS_ORIGIN | your web app URL (step 4) |
| REDIS_URL | optional. Without it, logged-out tokens are forgotten when the server restarts |

Do not set `ALLOW_DEV_RESET_TOKEN` in production.
Check: `https://<api>/health` returns `healthy`.

## 3. Web app (Render Static Site, Netlify or Vercel)
- Root directory: `mobile`
- Build command: `npm ci --legacy-peer-deps && npm run build:web`
- Publish directory: `dist`
- Environment variables: `NODE_VERSION=22`, `EXPO_PUBLIC_API_URL=https://<api>/api`

The API URL is baked in at build time: rebuild after changing it. HTTPS is required.

## 4. Connect
Set `CORS_ORIGIN` on the API to the exact web URL (no trailing slash). Add the admin dashboard URL too,
comma separated, if you deploy it. Redeploy the API.

## Password reset email
Reset codes are sent by SMTP. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`.
Render's free web services block ports 25, 465 and 587, so use a provider that offers port 2525
(for example Brevo) or a paid instance. Without SMTP, "Forgot password" sends nothing.

## Admin dashboard (optional)
Root directory `admin-dashboard`, build `npm ci`, start `npm start`, set `BACKEND_API_URL=https://<api>`.
Create the first admin as shown in SETUP_GUIDE.md.

## Know before you share it
- The blockchain and IPFS parts are simulated. Saved entries live (encrypted) in MongoDB.
- This app has not had an independent security audit. Do not ask people to trust it with important passwords yet.
- Android/iOS release: the project is on Expo SDK 50, which is old. Upgrade the SDK before publishing to app stores.
