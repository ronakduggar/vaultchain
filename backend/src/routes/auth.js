import express from "express";
import {
  getSalt,
  registerUser,
  loginUser,
  setupPin,
  verifyPin,
  setupBiometric,
  registerAdmin,
  loginAdmin,
  forgotPasswordUser,
  forgotPasswordAdmin,
  resetPasswordUser,
  resetPasswordAdmin,
  logout,
} from "../controllers/authController.js";
import { authMiddleware, userMiddleware } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyPrefix: "auth",
  message: "Too many authentication attempts, please try again later",
});

const pinLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: "pin",
  message: "Too many PIN attempts, please try again later",
});

// User routes (Zero-Knowledge & Standard)
router.get("/salt", authLimiter, getSalt);
router.post("/register", authLimiter, registerUser);
router.post("/login", authLimiter, loginUser);
router.post("/pin-setup", userMiddleware, pinLimiter, setupPin);
router.post("/pin-verify", userMiddleware, pinLimiter, verifyPin);
router.post("/biometric-setup", userMiddleware, setupBiometric);
router.post("/forgot-password", authLimiter, forgotPasswordUser);
router.post("/reset-password", authLimiter, resetPasswordUser);

// Admin routes (registerAdmin enforces bootstrap secret or existing admin JWT)
router.post("/admin/register", authLimiter, registerAdmin);
router.post("/admin/login", authLimiter, loginAdmin);
router.post("/admin/forgot-password", authLimiter, forgotPasswordAdmin);
router.post("/admin/reset-password", authLimiter, resetPasswordAdmin);

// Logout (protected)
router.post("/logout", authMiddleware, logout);

export default router;
