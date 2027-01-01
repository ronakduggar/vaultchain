/**
 * VaultChain IPFS Storage Service
 *
 * LOCAL SIMULATION MODE:
 * No Pinata/IPFS node credentials are configured in this client. Encrypted payloads
 * are kept in memory keyed by a SHA-256 content-derived mock CID, and cache misses
 * throw explicit errors instead of returning fabricated ciphertext.
 */

import { hashSHA256 } from "../utils/encryption";

export const IS_SIMULATED_IPFS = true;

const ipfsSimulatedStorage: Record<string, string> = {};

export const uploadToIPFS = async (encryptedJson: string): Promise<string> => {
  if (!encryptedJson || typeof encryptedJson !== "string") {
    throw new Error("IPFS Upload Failed: payload must be a non-empty string");
  }

  const digest = hashSHA256(encryptedJson);
  const cid = `Qm${digest.slice(0, 44)}`;

  ipfsSimulatedStorage[cid] = encryptedJson;
  await new Promise((resolve) => setTimeout(resolve, 250));

  return cid;
};

export const fetchFromIPFS = async (cid: string): Promise<string> => {
  if (!cid || typeof cid !== "string") {
    throw new Error("IPFS Retrieve Failed: CID is required");
  }
  await new Promise((resolve) => setTimeout(resolve, 200));

  const content = ipfsSimulatedStorage[cid];
  if (!content) {
    throw new Error(`IPFS Retrieve Failed: content not found for CID ${cid}`);
  }
  return content;
};

export const resetSimulatedIPFS = (): void => {
  for (const key of Object.keys(ipfsSimulatedStorage)) {
    delete ipfsSimulatedStorage[key];
  }
};
