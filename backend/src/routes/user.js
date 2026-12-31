import express from "express";
import User from "../models/User.js";
import SecurityLog from "../models/SecurityLog.js";
import { userMiddleware } from "../middleware/auth.js";
import {
  isEthAddress,
  parsePagination,
  getClientMeta,
} from "../services/authService.js";

const router = express.Router();

// 1. GET PROFILE & METRICS
router.get("/profile", userMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(
      "-passwordHash -loginHash -passwordResetTokenHash -passwordResetExpiresAt +pinHash"
    );
    if (!user) return res.status(404).json({ message: "User not found" });

    const obj = typeof user.toObject === "function" ? user.toObject() : { ...user };
    const hasPin = Boolean(obj.pinHash);
    delete obj.pinHash;
    return res.json({ ...obj, hasPin });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 2. CONNECT WALLET ADDRESS
// Note: binds a validated address format; production mainnet use should add SIWE signature verification.
router.post("/wallet-connect", userMiddleware, async (req, res) => {
  try {
    const { walletAddress } = req.body || {};
    if (!isEthAddress(walletAddress)) {
      return res.status(400).json({ message: "Valid Ethereum wallet address is required" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.walletAddress = walletAddress;
    await user.save();

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "WALLET_CONNECTED",
      status: "SUCCESS",
      details: `Wallet connected: ${walletAddress}`,
      ...getClientMeta(req),
    });

    return res.json({ message: "Wallet linked successfully", walletAddress: user.walletAddress });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 3. UPDATE SECURITY SCORE
router.post("/security-score", userMiddleware, async (req, res) => {
  try {
    const { score } = req.body || {};
    if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) {
      return res.status(400).json({ message: "Score must be a finite number between 0 and 100" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.securityScore = Math.round(score);
    await user.save();

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "SECURITY_SCORE_UPDATE",
      status: "SUCCESS",
      details: `Security score updated to ${user.securityScore}%`,
      ...getClientMeta(req),
    });

    return res.json({ message: "Security score updated", securityScore: user.securityScore });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 4. GET PERSONAL SECURITY LOGS
router.get("/logs", userMiddleware, async (req, res) => {
  try {
    const { limit, skip } = parsePagination(req.query, 10, 50);
    const logs = await SecurityLog.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    return res.json(logs);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

export default router;
