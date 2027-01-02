import { createClient } from "redis";

const inMemoryRevoked = new Map(); // tokenId -> expiresAtMs
let isRedisConnected = false;
let hasConnected = false;

const pruneExpired = (nowMs = Date.now()) => {
  for (const [tokenId, expiresAtMs] of inMemoryRevoked.entries()) {
    if (expiresAtMs <= nowMs) {
      inMemoryRevoked.delete(tokenId);
    }
  }
};

export const redisClient = createClient({
  url: process.env.REDIS_URL || "redis://127.0.0.1:6379",
  socket: {
    connectTimeout: 5000,
    // Give up if Redis was never reachable (so the server can still start); otherwise keep retrying
    reconnectStrategy: (retries) =>
      hasConnected ? Math.min(retries * 200, 5000) : new Error("Redis unavailable"),
  },
});

redisClient.on("ready", () => {
  isRedisConnected = true;
  hasConnected = true;
});

redisClient.on("end", () => {
  isRedisConnected = false;
});

redisClient.on("reconnecting", () => {
  isRedisConnected = false;
});

redisClient.on("error", (error) => {
  if (isRedisConnected) {
    console.error("Redis error:", error.message);
  }
  isRedisConnected = false;
});

export const connectRedis = async () => {
  try {
    if (!redisClient.isOpen) {
      await redisClient.connect();
      isRedisConnected = true;
      console.log("Redis Connected Successfully");
    }
  } catch {
    console.warn("Redis unavailable, using bounded memory fallback for token revocation");
    isRedisConnected = false;
  }
};

export const revokeToken = async (tokenId, expiresAt) => {
  if (!tokenId || typeof tokenId !== "string") {
    throw new Error("Invalid token identifier");
  }
  const nowSec = Date.now() / 1000;
  const expSec = typeof expiresAt === "number" && Number.isFinite(expiresAt) ? expiresAt : nowSec + 3600;
  const seconds = Math.ceil(expSec - nowSec);
  if (seconds <= 0) {
    return;
  }

  if (isRedisConnected && redisClient.isOpen) {
    try {
      await redisClient.set(`vaultchain:revoked:${tokenId}`, "1", { EX: seconds });
      return;
    } catch {
      // fall through to in-memory fallback
    }
  }
  pruneExpired();
  inMemoryRevoked.set(tokenId, expSec * 1000);
};

export const isTokenRevoked = async (tokenId) => {
  if (!tokenId || typeof tokenId !== "string") {
    return true;
  }
  if (isRedisConnected && redisClient.isOpen) {
    try {
      return Boolean(await redisClient.get(`vaultchain:revoked:${tokenId}`));
    } catch {
      // fall through to in-memory fallback
    }
  }
  pruneExpired();
  const expiresAtMs = inMemoryRevoked.get(tokenId);
  if (expiresAtMs === undefined) return false;
  if (expiresAtMs <= Date.now()) {
    inMemoryRevoked.delete(tokenId);
    return false;
  }
  return true;
};
