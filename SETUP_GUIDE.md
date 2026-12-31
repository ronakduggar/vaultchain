# VaultChain - Setup & Running Guide

Copy each module's `.env.example` to `.env` before starting services.

## Prerequisites

- Node.js 20+ (Node 24 recommended for native `node --test` on TypeScript utilities)
- MongoDB (local or Atlas URI in `backend/.env`)
- Redis (optional in dev; falls back to bounded in-memory revocation)

## 1. Backend API Server (Port 5000)

```bash
cd backend
cp .env.example .env
# Edit .env with MONGODB_URI, JWT_SECRET, ADMIN_BOOTSTRAP_SECRET, CORS_ORIGIN
npm install
npm start
```

Health check: `GET http://localhost:5000/health`  
Tests: `npm test`

### Bootstrap the First Admin Account

With zero admins in the database, register the first admin using the secret from `ADMIN_BOOTSTRAP_SECRET`:

```bash
curl -X POST http://localhost:5000/api/auth/admin/register \
  -H "Content-Type: application/json" \
  -H "X-Admin-Bootstrap-Secret: <YOUR_ADMIN_BOOTSTRAP_SECRET>" \
  -d '{"name":"Admin","email":"admin@example.com","password":"StrongPassword123!"}'
```

Subsequent admin registrations require an authenticated admin Bearer token.

## 2. Smart Contract (Hardhat)

```bash
cd blockchain
cp .env.example .env
npm install
npm run compile
npm test
```

Run a local node and deploy:

```bash
npx hardhat node
# In another terminal:
npx hardhat run scripts/deploy.js --network localhost
```

## 3. Admin Dashboard (Port 5001)

```bash
cd admin-dashboard
cp .env.example .env
npm install
npm start
```

Open `http://localhost:5001` and sign in with the admin account created above.  
`BACKEND_API_URL` is served dynamically via `/config.js` (default: `http://localhost:5000`).

## 4. Mobile App (Expo)

```bash
cd mobile
cp .env.example .env
# Android emulator: http://10.0.2.2:5000/api
# Physical device: http://<YOUR_LAN_IP>:5000/api
npm install --legacy-peer-deps
npm test
npm run typecheck
npm start
```

> **Note:** On mobile builds, `ethersService.ts` and `ipfsService.ts` run in explicit local simulation mode until live wallet signing and an IPFS node/gateway are integrated.

## API Overview

### Auth (`/api/auth`)
- `GET /salt?email=...` — Returns user salt (deterministic HMAC fallback prevents enumeration)
- `POST /register` — User registration (`loginHash` + `salt` or legacy `password`)
- `POST /login` — User login
- `POST /pin-setup` / `POST /pin-verify` — User-only PIN setup/verify (bcrypt-stored)
- `POST /biometric-setup` — User-only biometric preference toggle
- `POST /forgot-password` / `POST /reset-password` — Token reset (supports ZK reset, bumps `tokenVersion`)
- `POST /admin/register` / `POST /admin/login` — Admin auth (registration gated by bootstrap secret or admin JWT)
- `POST /admin/forgot-password` / `POST /admin/reset-password` — Admin reset flow
- `POST /logout` — Revokes active JWT (`jti`)

### User (`/api/users`, user role required)
- `GET /profile` — Profile metrics (excludes secrets, includes `hasPin`)
- `POST /wallet-connect` — Links validated `0x` Ethereum address
- `POST /security-score` — Stores validated `0..100` finite numeric score
- `GET /logs` — Paginated personal security logs

### Transactions (`/api/transactions`, user role required)
- `POST /log` — Logs validated tx metadata and updates storage delta (`STORE` +512, `DELETE` -512 min 0)
- `GET /history` — Paginated user transaction history

### Admin (`/api/admin`, admin role required)
- `GET /stats` — Active user count, avg security score, storage, and `txBreakdown`
- `GET /users` / `GET /users/:id` — Paginated user list / details
- `POST /toggle-status/:id` — Toggle user active flag (logs `ADMIN_TOGGLE_USER_STATUS`)
- `GET /logs` — Paginated security audit logs
- `GET /users/:id/transactions` — Paginated user transactions
