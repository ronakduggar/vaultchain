// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title VaultChain
 * @dev Decentralized registry mapping wallet addresses to encrypted IPFS CIDs.
 * IMPORTANT: All Ethereum contract storage, transaction calldata, and emitted events
 * are publicly readable. Confidentiality relies exclusively on client-side encryption
 * of both the IPFS payload and `_metadata`. Access checks enforce write isolation per wallet.
 */
contract VaultChain {
    uint256 public constant MAX_IPFS_HASH_BYTES = 128;
    uint256 public constant MAX_METADATA_BYTES = 4096;

    struct Record {
        string ipfsHash;    // IPFS CID of the encrypted credentials payload
        string metadata;    // Client-side encrypted label/domain identifier (optional)
        uint256 updatedAt;  // Unix timestamp of the operation
        bool isDeleted;     // Soft-delete flag to preserve record indices
    }

    mapping(address => Record[]) private userRecords;

    event PasswordStored(address indexed user, uint256 indexed index, string ipfsHash, uint256 timestamp);
    event PasswordUpdated(address indexed user, uint256 indexed index, string newIpfsHash, uint256 timestamp);
    event PasswordDeleted(address indexed user, uint256 indexed index, uint256 timestamp);

    /**
     * @notice Store a new password record reference on-chain
     * @param _ipfsHash Non-empty IPFS CID containing the encrypted password object
     * @param _metadata Client-encrypted metadata (optional)
     * @return index The index assigned to the new record
     */
    function storePasswordHash(
        string calldata _ipfsHash,
        string calldata _metadata
    ) external returns (uint256 index) {
        require(bytes(_ipfsHash).length > 0, "VaultChain: IPFS hash required");
        require(bytes(_ipfsHash).length <= MAX_IPFS_HASH_BYTES, "VaultChain: IPFS hash too long");
        require(bytes(_metadata).length <= MAX_METADATA_BYTES, "VaultChain: Metadata too long");

        Record memory newRecord = Record({
            ipfsHash: _ipfsHash,
            metadata: _metadata,
            updatedAt: block.timestamp,
            isDeleted: false
        });

        userRecords[msg.sender].push(newRecord);
        index = userRecords[msg.sender].length - 1;

        emit PasswordStored(msg.sender, index, _ipfsHash, block.timestamp);
    }

    /**
     * @notice Total number of records (including soft-deleted) for the caller
     */
    function getRecordCount() external view returns (uint256) {
        return userRecords[msg.sender].length;
    }

    /**
     * @notice Get all active (non-deleted) password records for the caller.
     * Prefer getPasswordHashesPaginated for large vaults.
     */
    function getPasswordHashes() external view returns (Record[] memory records, uint256[] memory indices) {
        Record[] storage allRecords = userRecords[msg.sender];
        uint256 count = 0;

        for (uint256 i = 0; i < allRecords.length; i++) {
            if (!allRecords[i].isDeleted) {
                count++;
            }
        }

        Record[] memory activeRecords = new Record[](count);
        uint256[] memory activeIndices = new uint256[](count);
        uint256 indexCounter = 0;

        for (uint256 i = 0; i < allRecords.length; i++) {
            if (!allRecords[i].isDeleted) {
                activeRecords[indexCounter] = allRecords[i];
                activeIndices[indexCounter] = i;
                indexCounter++;
            }
        }

        return (activeRecords, activeIndices);
    }

    /**
     * @notice Paginated scan over the caller's record slots, returning active entries in [_offset, _offset + _limit)
     */
    function getPasswordHashesPaginated(
        uint256 _offset,
        uint256 _limit
    ) external view returns (Record[] memory records, uint256[] memory indices, uint256 totalCount) {
        Record[] storage allRecords = userRecords[msg.sender];
        totalCount = allRecords.length;
        if (_offset >= totalCount || _limit == 0) {
            return (new Record[](0), new uint256[](0), totalCount);
        }

        uint256 end = _offset + _limit;
        if (end > totalCount) {
            end = totalCount;
        }

        uint256 activeCount = 0;
        for (uint256 i = _offset; i < end; i++) {
            if (!allRecords[i].isDeleted) {
                activeCount++;
            }
        }

        records = new Record[](activeCount);
        indices = new uint256[](activeCount);
        uint256 cursor = 0;
        for (uint256 i = _offset; i < end; i++) {
            if (!allRecords[i].isDeleted) {
                records[cursor] = allRecords[i];
                indices[cursor] = i;
                cursor++;
            }
        }
    }

    /**
     * @notice Update an existing password record
     */
    function updatePassword(
        uint256 _index,
        string calldata _newIpfsHash,
        string calldata _newMetadata
    ) external {
        require(_index < userRecords[msg.sender].length, "VaultChain: Index out of bounds");
        require(!userRecords[msg.sender][_index].isDeleted, "VaultChain: Record is deleted");
        require(bytes(_newIpfsHash).length > 0, "VaultChain: IPFS hash required");
        require(bytes(_newIpfsHash).length <= MAX_IPFS_HASH_BYTES, "VaultChain: IPFS hash too long");
        require(bytes(_newMetadata).length <= MAX_METADATA_BYTES, "VaultChain: Metadata too long");

        Record storage record = userRecords[msg.sender][_index];
        record.ipfsHash = _newIpfsHash;
        record.metadata = _newMetadata;
        record.updatedAt = block.timestamp;

        emit PasswordUpdated(msg.sender, _index, _newIpfsHash, block.timestamp);
    }

    /**
     * @notice Soft-delete a password record while preserving array indices
     */
    function deletePassword(uint256 _index) external {
        require(_index < userRecords[msg.sender].length, "VaultChain: Index out of bounds");
        require(!userRecords[msg.sender][_index].isDeleted, "VaultChain: Record already deleted");

        Record storage record = userRecords[msg.sender][_index];
        record.ipfsHash = "";
        record.metadata = "";
        record.isDeleted = true;
        record.updatedAt = block.timestamp;

        emit PasswordDeleted(msg.sender, _index, block.timestamp);
    }

    /**
     * @notice Get a single record by index for the caller
     */
    function getPasswordByIndex(uint256 _index) external view returns (Record memory) {
        require(_index < userRecords[msg.sender].length, "VaultChain: Index out of bounds");
        return userRecords[msg.sender][_index];
    }
}
