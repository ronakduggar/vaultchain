import express from "express";
import Transaction from "../models/Transaction.js";
import { userMiddleware } from "../middleware/auth.js";
import SecurityLog from "../models/SecurityLog.js";
import User from "../models/User.js";
import {
  isValidTxHash,
  isValidCid,
  parsePagination,
  getClientMeta,
} from "../services/authService.js";

const VALID_ACTIONS = new Set(["STORE", "UPDATE", "DELETE"]);
const STORAGE_DELTA_BY_ACTION = {
  STORE: 512,
  UPDATE: 0,
  DELETE: -512,
};

const router = express.Router();

// 1. LOG BLOCKCHAIN TRANSACTION
router.post("/log", userMiddleware, async (req, res) => {
  try {
    const { txHash, ipfsHash, actionType, gasUsed, blockNumber } = req.body || {};

    if (!isValidTxHash(txHash)) {
      return res.status(400).json({ message: "txHash must be a 0x-prefixed 64-hex string" });
    }
    if (!isValidCid(ipfsHash)) {
      return res.status(400).json({ message: "ipfsHash must be an alphanumeric CID string" });
    }
    if (typeof actionType !== "string" || !VALID_ACTIONS.has(actionType)) {
      return res.status(400).json({ message: "actionType must be STORE, UPDATE, or DELETE" });
    }
    if (typeof gasUsed !== "number" || !Number.isFinite(gasUsed) || gasUsed < 0) {
      return res.status(400).json({ message: "gasUsed must be a non-negative number" });
    }
    if (!Number.isInteger(blockNumber) || blockNumber < 0) {
      return res.status(400).json({ message: "blockNumber must be a non-negative integer" });
    }

    const transaction = new Transaction({
      userId: req.user.id,
      txHash,
      ipfsHash,
      actionType,
      gasUsed,
      blockNumber,
    });

    await transaction.save();

    let securityAction = "PASSWORD_ADD";
    if (actionType === "UPDATE") securityAction = "PASSWORD_UPDATE";
    if (actionType === "DELETE") securityAction = "PASSWORD_DELETE";

    await SecurityLog.create({
      userId: req.user.id,
      email: req.user.email,
      action: securityAction,
      status: "SUCCESS",
      details: `Logged on-chain action ${actionType} with txHash ${txHash} and IPFS CID ${ipfsHash}`,
      ...getClientMeta(req),
    });

    const delta = STORAGE_DELTA_BY_ACTION[actionType];
    if (delta !== 0) {
      await User.updateOne({ _id: req.user.id }, [
        {
          $set: {
            storageUsedBytes: {
              $max: [0, { $add: [{ $ifNull: ["$storageUsedBytes", 0] }, delta] }],
            },
          },
        },
      ]);
    }

    req.app?.get("io")?.to("admins").emit("admin_alert", {
      type: securityAction,
      actionType,
      txHash,
    });

    return res.status(201).json({ message: "Transaction logged successfully", transaction });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ message: "Transaction hash has already been logged" });
    }
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// 2. GET USER TRANSACTION HISTORY (paginated)
router.get("/history", userMiddleware, async (req, res) => {
  try {
    const { limit, skip } = parsePagination(req.query, 50, 100);
    const history = await Transaction.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    return res.json(history);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

export default router;
