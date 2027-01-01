import express from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import SecurityLog from "../models/SecurityLog.js";
import Transaction from "../models/Transaction.js";
import { adminMiddleware } from "../middleware/auth.js";
import { getClientMeta, parsePagination } from "../services/authService.js";

const SAFE_USER_PROJECTION =
  "-passwordHash -loginHash -pinHash -passwordResetTokenHash -passwordResetExpiresAt";

const router = express.Router();
router.use(adminMiddleware);

// 1. GET ADMIN STATISTICS
router.get("/stats", async (req, res) => {
  try {
    const activeUsersCount = await User.countDocuments({ isActive: true });
    const totalTransactions = await Transaction.countDocuments();

    const activeUsers = await User.find({ isActive: true }).select(
      "securityScore storageUsedBytes"
    );
    const avgSecurityScore =
      activeUsers.length > 0
        ? Math.round(
            activeUsers.reduce((sum, u) => sum + (u.securityScore ?? 100), 0) /
              activeUsers.length
          )
        : 100;

    const totalStorageBytes = activeUsers.reduce(
      (sum, u) => sum + (u.storageUsedBytes ?? 0),
      0
    );

    const breakdownAgg = await Transaction.aggregate([
      { $group: { _id: "$actionType", count: { $sum: 1 } } },
    ]);
    const txBreakdown = { STORE: 0, UPDATE: 0, DELETE: 0 };
    for (const row of breakdownAgg) {
      if (row._id in txBreakdown) {
        txBreakdown[row._id] = row.count;
      }
    }

    return res.json({
      totalUsers: activeUsersCount,
      totalTransactions,
      avgSecurityScore,
      totalStorageBytes,
      txBreakdown,
      timestamp: new Date(),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 2. GET ALL USERS (paginated)
router.get("/users", async (req, res) => {
  try {
    const { limit, skip } = parsePagination(req.query, 50, 100);
    const users = await User.find()
      .select(SAFE_USER_PROJECTION)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    return res.json(users);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 3. TOGGLE USER ACTIVE STATUS
router.post("/toggle-status/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.isActive = !user.isActive;
    await user.save();

    await SecurityLog.create({
      userId: user._id,
      email: user.email,
      action: "ADMIN_TOGGLE_USER_STATUS",
      status: "SUCCESS",
      details: `User status toggled to ${user.isActive ? "active" : "inactive"}`,
      ...getClientMeta(req),
    });

    req.app?.get("io")?.to("admins").emit("admin_alert", {
      type: "USER_STATUS_TOGGLED",
      userId: String(user._id),
      isActive: user.isActive,
    });

    return res.json({ message: "User status updated", isActive: user.isActive });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 4. GET SECURITY LOGS (paginated)
router.get("/logs", async (req, res) => {
  try {
    const { limit, skip } = parsePagination(req.query, 50, 100);
    const logs = await SecurityLog.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    return res.json(logs);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 5. GET USER DETAILS
router.get("/users/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const user = await User.findById(req.params.id).select(SAFE_USER_PROJECTION);
    if (!user) return res.status(404).json({ message: "User not found" });
    return res.json(user);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 6. GET USER TRANSACTIONS (paginated)
router.get("/users/:id/transactions", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const { limit, skip } = parsePagination(req.query, 50, 100);
    const transactions = await Transaction.find({ userId: req.params.id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    return res.json(transactions);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

export default router;
