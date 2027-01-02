import express from "express";
import VaultItem from "../models/VaultItem.js";
import { userMiddleware } from "../middleware/auth.js";

const MAX_ITEMS_PER_USER = 1000;
const MAX_ITEMS_PER_REQUEST = 50;
const ITEM_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

const router = express.Router();
router.use(userMiddleware);

const isValidItem = (item) =>
  item !== null &&
  typeof item === "object" &&
  typeof item.id === "string" &&
  ITEM_ID_RE.test(item.id) &&
  typeof item.encryptedData === "string" &&
  item.encryptedData.length > 0 &&
  item.encryptedData.length <= 20000 &&
  typeof item.category === "string" &&
  item.category.length <= 30 &&
  typeof item.isFavorite === "boolean" &&
  Number.isInteger(item.blockchainIndex) &&
  item.blockchainIndex >= 0 &&
  Number.isFinite(item.updatedAt);

// List the caller's encrypted records
router.get("/", async (req, res) => {
  try {
    const docs = await VaultItem.find({ userId: req.user.id }).sort({ createdAt: 1 }).lean();
    return res.json(
      docs.map((d) => ({
        id: d.itemId,
        encryptedData: d.encryptedData,
        category: d.category,
        isFavorite: d.isFavorite,
        blockchainIndex: d.blockchainIndex,
        updatedAt: d.modifiedAt,
      }))
    );
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// Create or update records (also used by backup restore)
router.put("/", async (req, res) => {
  try {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS_PER_REQUEST) {
      return res.status(400).json({ message: `Send between 1 and ${MAX_ITEMS_PER_REQUEST} items` });
    }
    if (!items.every(isValidItem)) {
      return res.status(400).json({ message: "Invalid vault item (is the note too long?)" });
    }

    const ids = items.map((i) => i.id);
    const total = await VaultItem.countDocuments({ userId: req.user.id });
    const existing = await VaultItem.countDocuments({ userId: req.user.id, itemId: { $in: ids } });
    if (total + new Set(ids).size - existing > MAX_ITEMS_PER_USER) {
      return res.status(400).json({ message: `Vault limit of ${MAX_ITEMS_PER_USER} items reached` });
    }

    await VaultItem.bulkWrite(
      items.map((i) => ({
        updateOne: {
          filter: { userId: req.user.id, itemId: i.id },
          update: {
            $set: {
              encryptedData: i.encryptedData,
              category: i.category,
              isFavorite: i.isFavorite,
              blockchainIndex: i.blockchainIndex,
              modifiedAt: i.updatedAt,
            },
          },
          upsert: true,
        },
      }))
    );
    return res.json({ saved: items.length });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

router.delete("/:itemId", async (req, res) => {
  try {
    const { itemId } = req.params;
    if (!ITEM_ID_RE.test(itemId)) {
      return res.status(400).json({ message: "Invalid item ID" });
    }
    await VaultItem.deleteOne({ userId: req.user.id, itemId });
    return res.json({ message: "Deleted" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

export default router;
