const { expect } = require("chai");
const { ethers } = require("hardhat");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

describe("VaultChain Smart Contract", function () {
  let vaultChain;
  let owner;
  let addr1;

  beforeEach(async function () {
    [owner, addr1] = await ethers.getSigners();
    const VaultChainFactory = await ethers.getContractFactory("VaultChain");
    vaultChain = await VaultChainFactory.deploy();
  });

  describe("Storing and Retrieving Password References", function () {
    it("should store a password reference and retrieve it", async function () {
      const ipfsHash = "QmXoypizjW3WknFixtdKLw51xx5v25deY25Ep6VAov65xx";
      const metadata = "Encrypted Website Title & Username";

      await expect(vaultChain.storePasswordHash(ipfsHash, metadata))
        .to.emit(vaultChain, "PasswordStored")
        .withArgs(owner.address, 0, ipfsHash, anyValue);

      const [records, indices] = await vaultChain.getPasswordHashes();
      expect(records.length).to.equal(1);
      expect(records[0].ipfsHash).to.equal(ipfsHash);
      expect(records[0].metadata).to.equal(metadata);
      expect(records[0].isDeleted).to.equal(false);
      expect(indices[0]).to.equal(0);
      expect(await vaultChain.getRecordCount()).to.equal(1);
    });

    it("should reject empty or oversized IPFS hashes", async function () {
      await expect(vaultChain.storePasswordHash("", "meta"))
        .to.be.revertedWith("VaultChain: IPFS hash required");
      await expect(vaultChain.storePasswordHash("Q".repeat(129), "meta"))
        .to.be.revertedWith("VaultChain: IPFS hash too long");
    });

    it("should partition records between different users", async function () {
      await vaultChain.storePasswordHash("QmUser1Hash", "User1Meta");
      await vaultChain.connect(addr1).storePasswordHash("QmUser2Hash", "User2Meta");

      const [recordsOwner] = await vaultChain.getPasswordHashes();
      expect(recordsOwner.length).to.equal(1);
      expect(recordsOwner[0].ipfsHash).to.equal("QmUser1Hash");

      const [recordsAddr1] = await vaultChain.connect(addr1).getPasswordHashes();
      expect(recordsAddr1.length).to.equal(1);
      expect(recordsAddr1[0].ipfsHash).to.equal("QmUser2Hash");
    });

    it("should support paginated queries across active and deleted records", async function () {
      await vaultChain.storePasswordHash("QmHash0", "M0");
      await vaultChain.storePasswordHash("QmHash1", "M1");
      await vaultChain.storePasswordHash("QmHash2", "M2");
      await vaultChain.deletePassword(1);

      const [records, indices, total] = await vaultChain.getPasswordHashesPaginated(0, 2);
      expect(total).to.equal(3);
      expect(records.length).to.equal(1);
      expect(records[0].ipfsHash).to.equal("QmHash0");
      expect(indices[0]).to.equal(0);

      const [page2, indices2] = await vaultChain.getPasswordHashesPaginated(2, 2);
      expect(page2.length).to.equal(1);
      expect(page2[0].ipfsHash).to.equal("QmHash2");
      expect(indices2[0]).to.equal(2);
    });

    it("should support getPasswordByIndex and reject out-of-bounds access", async function () {
      await vaultChain.storePasswordHash("QmSingle", "Meta");
      const rec = await vaultChain.getPasswordByIndex(0);
      expect(rec.ipfsHash).to.equal("QmSingle");

      await expect(vaultChain.getPasswordByIndex(1))
        .to.be.revertedWith("VaultChain: Index out of bounds");
      await expect(vaultChain.connect(addr1).getPasswordByIndex(0))
        .to.be.revertedWith("VaultChain: Index out of bounds");
    });
  });

  describe("Updating Records", function () {
    it("should allow a user to update their stored password reference", async function () {
      await vaultChain.storePasswordHash("QmInitialHash", "InitialMeta");

      await expect(vaultChain.updatePassword(0, "QmUpdatedHash", "Updated Metadata"))
        .to.emit(vaultChain, "PasswordUpdated")
        .withArgs(owner.address, 0, "QmUpdatedHash", anyValue);

      const [records] = await vaultChain.getPasswordHashes();
      expect(records[0].ipfsHash).to.equal("QmUpdatedHash");
      expect(records[0].metadata).to.equal("Updated Metadata");
    });

    it("should revert for invalid index, empty hash, deleted record, or another user", async function () {
      await expect(vaultChain.updatePassword(0, "QmHash", "meta"))
        .to.be.revertedWith("VaultChain: Index out of bounds");

      await vaultChain.storePasswordHash("QmHash1", "Meta1");
      await expect(vaultChain.updatePassword(0, "", "Meta1"))
        .to.be.revertedWith("VaultChain: IPFS hash required");
      await expect(vaultChain.connect(addr1).updatePassword(0, "QmHijack", "Bad"))
        .to.be.revertedWith("VaultChain: Index out of bounds");

      await vaultChain.deletePassword(0);
      await expect(vaultChain.updatePassword(0, "QmAfterDel", "Meta"))
        .to.be.revertedWith("VaultChain: Record is deleted");
    });
  });

  describe("Deleting Records", function () {
    it("should soft delete and clear stored fields while preserving indices", async function () {
      await vaultChain.storePasswordHash("QmHash1", "Meta1");
      await vaultChain.storePasswordHash("QmHash2", "Meta2");

      await expect(vaultChain.deletePassword(0))
        .to.emit(vaultChain, "PasswordDeleted")
        .withArgs(owner.address, 0, anyValue);

      const deleted = await vaultChain.getPasswordByIndex(0);
      expect(deleted.isDeleted).to.equal(true);
      expect(deleted.ipfsHash).to.equal("");
      expect(deleted.metadata).to.equal("");

      const [records, indices] = await vaultChain.getPasswordHashes();
      expect(records.length).to.equal(1);
      expect(records[0].ipfsHash).to.equal("QmHash2");
      expect(indices[0]).to.equal(1);
    });

    it("should fail on double delete, out-of-bounds, or another user", async function () {
      await expect(vaultChain.deletePassword(0))
        .to.be.revertedWith("VaultChain: Index out of bounds");

      await vaultChain.storePasswordHash("QmHash1", "Meta1");
      await expect(vaultChain.connect(addr1).deletePassword(0))
        .to.be.revertedWith("VaultChain: Index out of bounds");

      await vaultChain.deletePassword(0);
      await expect(vaultChain.deletePassword(0))
        .to.be.revertedWith("VaultChain: Record already deleted");
    });
  });
});
