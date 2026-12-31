# VaultChain

VaultChain is a zero-knowledge encrypted password manager prototype with an Express/MongoDB backend, an admin dashboard, a Hardhat Solidity smart contract, and an Expo React Native client.

## Project Structure

```
vaultchain/
├── mobile/                 # React Native / Expo client
├── backend/                # Node.js Express API + Socket.io server (default port 5000)
├── blockchain/             # Hardhat smart contract (VaultChain.sol) + tests + deploy script
└── admin-dashboard/        # Authenticated admin web console (default port 5001)
```

## Security Design & Current Scope

1. **Client-Side Cryptography (`mobile/src/utils/encryption.ts`)**:
   - Generates a 128-bit CSPRNG salt (`crypto.getRandomValues`).
   - Derives a 256-bit master key via PBKDF2-HMAC-SHA256 (`100,000` iterations in pure-JS CryptoJS; raise further when migrating to native WebCrypto/Argon2id).
   - Separates keys by domain: `loginHash = SHA-256("vaultchain:auth:" + masterKey)`, `encKey = SHA-256("vaultchain:enc:" + masterKey)`, `macKey = SHA-256("vaultchain:mac:" + masterKey)`.
   - Encrypts payloads with **AES-256-CBC + HMAC-SHA256 (Encrypt-then-MAC, v2)** and still reads legacy v1 payloads.
2. **Backend Authentication (`backend/`)**:
   - Never stores plaintext `loginHash`; hashes it with bcrypt (cost 12) and migrates legacy rows on login using `timingSafeEqual`.
   - Prevents user enumeration on `GET /api/auth/salt` via deterministic HMAC fallback salts.
   - Revokes JWTs via Redis (with bounded TTL-evicting in-memory fallback) and invalidates all active tokens on password reset via `tokenVersion` and account deactivation checks.
   - Requires `X-Admin-Bootstrap-Secret` for the first admin account and an authenticated admin JWT thereafter.
   - Note: `wallet-connect` validates Ethereum address format; mainnet production should add SIWE signature verification.
3. **Blockchain & IPFS Status**:
   - `blockchain/contracts/VaultChain.sol` is compiled and tested with Hardhat.
   - The mobile client's `ethersService.ts` and `ipfsService.ts` currently run in explicit **local simulation mode** (`isSimulated: true`) until wallet signing (`ethers` + WalletConnect) and an IPFS/Pinata gateway are wired in.
   - Note: On public Ethereum chains, contract storage, calldata, and events are publicly readable. Confidentiality depends strictly on client-side encryption of both payload and metadata.

## Setup Instructions

Copy each module's `.env.example` to `.env` and fill in values before running.

### 1. Compile & Test Smart Contract
```bash
cd blockchain
npm install
npm run compile
npm test
```

### 2. Start Core API Backend (Port 5000)
```bash
cd backend
npm install
npm start
npm test
```

### 3. Start Admin Dashboard (Port 5001)
```bash
cd admin-dashboard
npm install
npm start
```

### 4. Start Mobile Client
```bash
cd mobile
npm install --legacy-peer-deps
npm test
npm run typecheck
npm start
```
