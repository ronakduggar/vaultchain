import api from "./apiService";
import { decryptLocal, hashSHA256 } from "../utils/encryption";
import type { VaultItem } from "../redux/vaultSlice";

interface StoredItem {
  id: string;
  encryptedData: string;
  category: string;
  isFavorite: boolean;
  blockchainIndex: number;
  updatedAt: number;
}

const BATCH_MAX_ITEMS = 50;
const BATCH_MAX_CHARS = 60000; // stays under the server's 100kb body limit

const toStored = (item: VaultItem): StoredItem => ({
  id: item.id,
  encryptedData: item.encryptedData,
  category: item.category,
  isFavorite: item.isFavorite,
  blockchainIndex: item.blockchainIndex,
  updatedAt: item.updatedAt,
});

export const fetchStoredItems = async (): Promise<StoredItem[]> => {
  const res = await api.get("/vault");
  return res.data;
};

/** Downloads the encrypted vault and decrypts titles/usernames in memory. */
export const loadVault = async (
  masterKeyHex: string
): Promise<{ items: VaultItem[]; unreadableIds: string[] }> => {
  const stored = await fetchStoredItems();
  const items: VaultItem[] = [];
  const unreadableIds: string[] = [];

  for (const record of stored) {
    try {
      const plain = JSON.parse(decryptLocal(record.encryptedData, masterKeyHex));
      items.push({
        ...record,
        // same content-derived ID that ipfsService produces
        ipfsHash: `Qm${hashSHA256(record.encryptedData).slice(0, 44)}`,
        websiteName: String(plain.websiteName || "Untitled"),
        username: String(plain.username || ""),
      });
    } catch {
      unreadableIds.push(record.id);
    }
  }
  return { items, unreadableIds };
};

export const saveItems = async (items: VaultItem[]): Promise<void> => {
  let batch: StoredItem[] = [];
  let size = 0;
  for (const item of items) {
    const record = toStored(item);
    const length = record.encryptedData.length + 300;
    if (batch.length && (batch.length >= BATCH_MAX_ITEMS || size + length > BATCH_MAX_CHARS)) {
      await api.put("/vault", { items: batch });
      batch = [];
      size = 0;
    }
    batch.push(record);
    size += length;
  }
  if (batch.length) await api.put("/vault", { items: batch });
};

export const removeItem = async (id: string): Promise<void> => {
  await api.delete(`/vault/${encodeURIComponent(id)}`);
};
