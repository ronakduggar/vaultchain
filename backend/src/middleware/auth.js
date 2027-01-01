import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Admin from "../models/Admin.js";
import { isTokenRevoked } from "../config/redis.js";
import { getJwtSecret } from "../services/authService.js";

const loadAccount = async (role, id) => {
  const Model = role === "admin" ? Admin : role === "user" ? User : null;
  if (!Model) return null;
  return await Model.findById(id).select("isActive tokenVersion");
};

export const verifyTokenPayload = async (token, requiredRole = null) => {
  if (!token || typeof token !== "string") {
    const err = new Error("Authorization token is required");
    err.status = 401;
    throw err;
  }

  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
  } catch {
    const err = new Error("Token is invalid or expired");
    err.status = 401;
    throw err;
  }

  if (!payload || !payload.id || !payload.jti || typeof payload.jti !== "string") {
    const err = new Error("Token is invalid or expired");
    err.status = 401;
    throw err;
  }

  if (requiredRole && payload.role !== requiredRole) {
    const err = new Error("Insufficient permissions");
    err.status = 403;
    throw err;
  }

  if (await isTokenRevoked(payload.jti)) {
    const err = new Error("Session has been logged out");
    err.status = 401;
    throw err;
  }

  const account = await loadAccount(payload.role, payload.id);
  if (!account || !account.isActive) {
    const err = new Error("Account is inactive or unavailable");
    err.status = 401;
    throw err;
  }

  if ((payload.tv ?? 0) !== (account.tokenVersion ?? 0)) {
    const err = new Error("Session is no longer valid");
    err.status = 401;
    throw err;
  }

  return payload;
};

const extractBearerToken = (req) => {
  const header = req.headers?.authorization;
  return typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7).trim() : null;
};

const authenticate = (requiredRole = null) => async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    req.user = await verifyTokenPayload(token, requiredRole);
    return next();
  } catch (error) {
    const status = error.status || 401;
    return res.status(status).json({ message: error.message || "Unauthorized" });
  }
};

export const verifySocketToken = async (token) => {
  return await verifyTokenPayload(token, null);
};

export const extractBearer = extractBearerToken;
export const authMiddleware = authenticate();
export const userMiddleware = authenticate("user");
export const adminMiddleware = authenticate("admin");
