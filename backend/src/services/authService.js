import crypto from "crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const HEX_64_RE = /^[a-fA-F0-9]{64}$/;
const ETH_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const CID_RE = /^[a-zA-Z0-9]{8,128}$/;

export const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || typeof secret !== "string") {
    throw new Error("JWT_SECRET is not configured");
  }
  return secret;
};

export const hashPassword = async (password) => {
  return await bcrypt.hash(password, 12);
};

export const comparePassword = async (password, hash) => {
  if (typeof password !== "string" || typeof hash !== "string" || !hash) {
    return false;
  }
  return await bcrypt.compare(password, hash);
};

export const issueToken = (account, role) => {
  return jwt.sign(
    {
      id: account._id,
      email: account.email,
      name: account.name,
      role,
      tv: account.tokenVersion ?? 0,
    },
    getJwtSecret(),
    {
      algorithm: "HS256",
      expiresIn: "7d",
      jwtid: crypto.randomUUID(),
    }
  );
};

export const hashToken = (token) => {
  return crypto.createHash("sha256").update(token).digest("hex");
};

export const safeTimingEqualStrings = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

export const compareTokenHash = (providedToken, storedHash) => {
  if (typeof providedToken !== "string" || typeof storedHash !== "string") return false;
  if (!HEX_64_RE.test(storedHash)) return false;
  try {
    const providedBuffer = Buffer.from(hashToken(providedToken), "hex");
    const storedBuffer = Buffer.from(storedHash, "hex");
    if (providedBuffer.length !== storedBuffer.length) return false;
    return crypto.timingSafeEqual(providedBuffer, storedBuffer);
  } catch {
    return false;
  }
};

export const generateResetToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

export const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

export const deriveFakeSalt = (normalizedEmail) => {
  return crypto
    .createHmac("sha256", getJwtSecret())
    .update(`vaultchain-salt:${normalizedEmail}`)
    .digest("hex")
    .slice(0, 32);
};

export const isValidHex64 = (value) => typeof value === "string" && HEX_64_RE.test(value);
export const isValidSalt = (value) =>
  typeof value === "string" && value.length >= 16 && value.length <= 128;
export const isEthAddress = (value) => typeof value === "string" && ETH_ADDRESS_RE.test(value);
export const isValidTxHash = (value) => typeof value === "string" && TX_HASH_RE.test(value);
export const isValidCid = (value) => typeof value === "string" && CID_RE.test(value);

export const parsePagination = (query, defaultLimit = 50, maxLimit = 100) => {
  const rawLimit = Number.parseInt(query?.limit, 10);
  const rawPage = Number.parseInt(query?.page, 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : defaultLimit;
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  return { limit, page, skip: (page - 1) * limit };
};

export const getClientMeta = (req) => ({
  ipAddress: typeof req.ip === "string" ? req.ip.slice(0, 64) : "unknown",
  deviceInfo:
    typeof req.get === "function"
      ? (req.get("user-agent") || "unknown").slice(0, 200)
      : "unknown",
});

export const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  salt: user.salt || "",
  walletAddress: user.walletAddress || "",
  isBiometricEnabled: Boolean(user.isBiometricEnabled),
  hasPin: Boolean(user.pinHash),
  securityScore: user.securityScore ?? 100,
});
