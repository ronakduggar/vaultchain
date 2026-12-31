# VaultChain - Audit & Bugfix Summary

**Branch**: `Pranshul`  
**Status**: Security & functional bugs fixed across all modules; see "Remaining Production Prerequisites" before live mainnet/cloud deployment.

## Key Fixes Applied

### Backend (`backend/`)
- **Admin registration lockdown**: `POST /api/auth/admin/register` now requires `X-Admin-Bootstrap-Secret` when no admins exist (fail-closed if unset) and an authenticated admin JWT thereafter.
- **Zero-knowledge auth hardening**:
  - Removed plaintext `loginHash` storage; bcrypt-hashes `loginHash` on register/reset and migrates legacy rows via constant-time compare on login.
  - Added deterministic HMAC fallback salts on `GET /api/auth/salt` to prevent user enumeration.
  - Stopped returning `resetToken` unless both `NODE_ENV=development` and `ALLOW_DEV_RESET_TOKEN=true`.
  - Updated `reset-password` to support ZK resets (`loginHash` + `salt`), clear legacy `loginHash`, and increment `tokenVersion` to invalidate existing JWTs.
  - Marked `User.pinHash` as `select: false`, bcrypt-hashed PIN digests server-side, and added `POST /api/auth/pin-verify` with strict rate limiting.
- **Middleware, CORS, Socket.io, & Logging**:
  - Added `ADMIN_TOGGLE_USER_STATUS` and `PIN_VERIFY` to `SecurityLogSchema.action.enum` (fixing the guaranteed HTTP 500 in `POST /api/admin/toggle-status/:id`).
  - Dynamic `JWT_SECRET` lookup, HS256 algorithm pinning, `isActive` and `tokenVersion` checks on every authenticated request, and strict role guards (`userMiddleware` vs `adminMiddleware`).
  - Replaced `origin: true` CORS with allowlist `CORS_ORIGIN` and authenticated Socket.io connections (admin-only `"admins"` room; removed unauthenticated `security_alert` relay).
  - Replaced unbounded `Set` in `redis.js` with a TTL-pruning `Map` and accurate Redis connection event handling.
  - Redacted credentials from MongoDB connection log output.
  - Added security headers, `100kb` JSON limit, sliding-window rate limiters, 404/JSON error handlers, and graceful shutdown.
  - Added strict validation (`normalizeEmail`, Ethereum address format, finite `0..100` score, tx hash/CID/action/gas/blockNumber), `E11000` → `409` mapping, atomic storage delta (`STORE: +512`, `UPDATE: 0`, `DELETE: -512` clamped ≥ 0), pagination, `ObjectId` checks, `?? 100` score averaging, and `txBreakdown` aggregation.
  - Exported `createApp()` from `server.js` and added `backend/test/backend.test.js` (`npm test`).

### Admin Dashboard (`admin-dashboard/`)
- Added an Admin Sign-In overlay storing JWTs in `sessionStorage` with Bearer headers on all API calls, `res.ok` checks, Sign Out revocation, and authenticated Socket.io loading from the backend (`/socket.io/socket.io.js`).
- Eliminated stored XSS (`innerHTML` and inline `onclick` replaced with DOM nodes, `textContent`, and `addEventListener`).
- Removed external `lucide@latest` CDN script in favor of inline SVGs, fixed the duplicate `style` attribute and inline styles, aligned backend URL via runtime `/config.js` (default `http://localhost:5000`), fixed `avgSecurityScore ?? 100`, and wired the transaction chart to live `txBreakdown` counts.

### Blockchain (`blockchain/`)
- Updated `VaultChain.sol` NatSpec to clarify Ethereum public visibility; added non-empty/max-length bounds on `_ipfsHash` and `_metadata`; added `getRecordCount()` and `getPasswordHashesPaginated(offset, limit)`; cleared stored strings on soft-delete.
- Added `localhost` and conditional `sepolia` network config in `hardhat.config.js`, created `scripts/deploy.js`, resynced `package-lock.json`, and expanded `test/VaultChain.test.js` (9 passing tests).

### Mobile (`mobile/`)
- **Cryptography**: Upgraded `encryptLocal`/`decryptLocal` to v2 Encrypt-then-MAC (`AES-256-CBC` + `HMAC-SHA256`) with v1 legacy read compatibility, domain-separated keys (`deriveLoginHash`, enc/mac subkeys), 128-bit CSPRNG salts, `100,000`-iteration PBKDF2 default, salted PBKDF2 PIN hashing, CSPRNG unbiased password generation with accurate symbol entropy, and backup payload validation.
- **Services & Data Integrity**: Aligned `apiService` to `EXPO_PUBLIC_API_URL` (default `http://localhost:5000/api`), fixed `401` handling to clear vault state, explicitly marked local simulation in `ethersService`/`ipfsService`, returned real `blockchainIndex` on store, threw on IPFS cache misses, and logged real receipts on delete/update.
- **Screens & State**: Fixed hardcoded `blockchainIndex = 0`, added Unlock mode and 15-minute idle auto-lock, fixed PIN setup running on every login, replaced hardcoded wallet address with validated input, implemented credential editing, implemented encrypted backup restore modal, wired theme mode + biometric Redux sync + logout revocation, replaced fake breach scan and fake tx history fallback with honest states, added bottom padding under the tab bar, fixed `0%` security score display, wrapped clipboard copies with 30s auto-clear for secrets, and added `typecheck` + expanded `encryption.test.ts`.

## Remaining Production Prerequisites
1. Wire live `ethers` + WalletConnect/SIWE signing and a real IPFS/Pinata node into the mobile client (currently explicit local simulation).
2. Add a native CSPRNG polyfill (`react-native-get-random-values`) and consider migrating pure-JS CryptoJS to native WebCrypto/Argon2id with ≥600,000 PBKDF2 iterations on device.
3. Configure an external k-anonymity breach feed (e.g., HIBP) if dark-web breach checking is required.
4. Set strong production values for `JWT_SECRET`, `ADMIN_BOOTSTRAP_SECRET`, `CORS_ORIGIN`, `MONGODB_URI`, `REDIS_URL`, and `SMTP_*`, and use a distributed rate-limit store (e.g., Redis) when scaling horizontally.
5. Upgrade legacy mobile/blockchain dependency versions (`expo@50`, `react-native@0.73`, `crypto-js@4.2`, `hardhat@2`) in a dedicated maintenance pass.
