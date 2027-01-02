import mongoose from "mongoose";

// Only ciphertext is stored here. Titles, usernames and passwords are never sent in plaintext.
const VaultItemSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    itemId: { type: String, required: true },
    encryptedData: { type: String, required: true, maxlength: 20000 },
    category: { type: String, default: "Logins", maxlength: 30 },
    isFavorite: { type: Boolean, default: false },
    blockchainIndex: { type: Number, default: 0, min: 0 },
    modifiedAt: { type: Number, default: () => Date.now() },
  },
  { timestamps: true }
);

VaultItemSchema.index({ userId: 1, itemId: 1 }, { unique: true });

export default mongoose.model("VaultItem", VaultItemSchema);
