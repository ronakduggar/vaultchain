/**
 * VaultChain Blockchain Registry Service
 *
 * LOCAL SIMULATION MODE:
 * `ethers` and a wallet signer SDK are not yet bundled in `mobile/package.json`.
 * This service mirrors the VaultChain.sol interface in memory so the UI flows can
 * be exercised locally. Every receipt explicitly sets `isSimulated: true`.
 */

import { getRandomBytesHex } from "../utils/encryption";

export const IS_SIMULATED_BLOCKCHAIN = true;
export const CONTRACT_ADDRESS =
  process.env.EXPO_PUBLIC_CONTRACT_ADDRESS || "Not configured (Local Simulation)";

export interface BlockchainRecord {
  ipfsHash: string;
  metadata: string;
  updatedAt: number;
  isDeleted: boolean;
}

export interface TransactionReceipt {
  txHash: string;
  blockNumber: number;
  gasUsed: number;
  network: string;
  blockchainIndex: number;
  isSimulated: boolean;
}

const contractSimulatedState: BlockchainRecord[] = [];
let simulatedBlockHeight = 12053420;

const makeReceipt = (blockchainIndex: number, gasUsed: number): TransactionReceipt => {
  simulatedBlockHeight += 1;
  return {
    txHash: `0x${getRandomBytesHex(32)}`,
    blockNumber: simulatedBlockHeight,
    gasUsed,
    network: "Local Simulation (not broadcast on-chain)",
    blockchainIndex,
    isSimulated: IS_SIMULATED_BLOCKCHAIN,
  };
};

export const storeRecordOnChain = async (
  ipfsHash: string,
  metadata: string
): Promise<TransactionReceipt> => {
  if (!ipfsHash) {
    throw new Error("VaultChain: IPFS hash required");
  }
  await new Promise((resolve) => setTimeout(resolve, 400));

  const index = contractSimulatedState.length;
  contractSimulatedState.push({
    ipfsHash,
    metadata,
    updatedAt: Math.floor(Date.now() / 1000),
    isDeleted: false,
  });

  return makeReceipt(index, 47213);
};

export const getRecordsFromChain = async (): Promise<{
  records: BlockchainRecord[];
  indices: number[];
}> => {
  await new Promise((resolve) => setTimeout(resolve, 200));

  const records: BlockchainRecord[] = [];
  const indices: number[] = [];

  contractSimulatedState.forEach((rec, idx) => {
    if (!rec.isDeleted) {
      records.push(rec);
      indices.push(idx);
    }
  });

  return { records, indices };
};

export const updateRecordOnChain = async (
  index: number,
  newIpfsHash: string,
  newMetadata: string
): Promise<TransactionReceipt> => {
  if (!newIpfsHash) {
    throw new Error("VaultChain: IPFS hash required");
  }
  await new Promise((resolve) => setTimeout(resolve, 350));

  if (index < 0 || index >= contractSimulatedState.length || contractSimulatedState[index].isDeleted) {
    throw new Error("Smart Contract Error: Record deleted or out of bounds");
  }

  contractSimulatedState[index] = {
    ipfsHash: newIpfsHash,
    metadata: newMetadata,
    updatedAt: Math.floor(Date.now() / 1000),
    isDeleted: false,
  };

  return makeReceipt(index, 29844);
};

export const deleteRecordOnChain = async (index: number): Promise<TransactionReceipt> => {
  await new Promise((resolve) => setTimeout(resolve, 300));

  if (index < 0 || index >= contractSimulatedState.length || contractSimulatedState[index].isDeleted) {
    throw new Error("Smart Contract Error: Record already deleted or out of bounds");
  }

  contractSimulatedState[index].ipfsHash = "";
  contractSimulatedState[index].metadata = "";
  contractSimulatedState[index].isDeleted = true;
  contractSimulatedState[index].updatedAt = Math.floor(Date.now() / 1000);

  return makeReceipt(index, 14210);
};

/** Rebuild simulated registry slots for records loaded from the server (e.g. after a restart). */
export const hydrateSimulatedChain = (
  records: { blockchainIndex: number; ipfsHash: string }[]
): void => {
  contractSimulatedState.length = 0;
  const size = records.reduce((max, r) => Math.max(max, r.blockchainIndex + 1), 0);
  for (let i = 0; i < size; i++) {
    contractSimulatedState.push({ ipfsHash: "", metadata: "", updatedAt: 0, isDeleted: true });
  }
  for (const r of records) {
    contractSimulatedState[r.blockchainIndex] = {
      ipfsHash: r.ipfsHash,
      metadata: "",
      updatedAt: Math.floor(Date.now() / 1000),
      isDeleted: false,
    };
  }
};

export const resetSimulatedChain = (): void => {
  contractSimulatedState.length = 0;
};
