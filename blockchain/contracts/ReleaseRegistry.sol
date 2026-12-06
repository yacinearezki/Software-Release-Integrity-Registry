// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ReleaseRegistry - append-only, on-chain integrity registry for software releases
/// @notice This is the smart-contract anchor of the Software Release Integrity Registry.
///         Only 32-byte hashes and release metadata live on chain; the actual files
///         never do. The contract enforces two invariants that the compromised-server
///         scenario breaks in a centralised design:
///         (1) the log is append-only - there is no function that edits or deletes an entry;
///         (2) publishing and revoking are gated by an on-chain MAINTAINER_ROLE, so the
///         contract itself rejects unauthorised callers (not just the front-end hiding buttons).
contract ReleaseRegistry {
    // ---------------------------------------------------------------- roles

    address public admin;
    mapping(address => bool) public isMaintainer;

    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);
    event MaintainerGranted(address indexed account, address indexed by);
    event MaintainerRevoked(address indexed account, address indexed by);

    error NotAdmin();
    error NotMaintainer();
    error ZeroAddress();

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier onlyMaintainer() {
        if (!isMaintainer[msg.sender]) revert NotMaintainer();
        _;
    }

    constructor(address initialAdmin) {
        if (initialAdmin == address(0)) revert ZeroAddress();
        admin = initialAdmin;
        isMaintainer[initialAdmin] = true;
        emit MaintainerGranted(initialAdmin, address(0));
    }

    /// @notice Grant maintainer rights. Admin only.
    function grantMaintainer(address account) external onlyAdmin {
        if (account == address(0)) revert ZeroAddress();
        isMaintainer[account] = true;
        emit MaintainerGranted(account, msg.sender);
    }

    /// @notice Revoke maintainer rights. Admin only. The admin can never revoke itself,
    ///         guaranteeing at least one maintainer remains.
    function revokeMaintainer(address account) external onlyAdmin {
        if (account == address(0)) revert ZeroAddress();
        if (account == admin) revert NotAdmin();
        isMaintainer[account] = false;
        emit MaintainerRevoked(account, msg.sender);
    }

    /// @notice Hand administration to a new address. Admin only.
    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert ZeroAddress();
        emit AdminTransferred(admin, newAdmin);
        admin = newAdmin;
    }

    // --------------------------------------------------------------- entries

    enum Kind { Publish, Revoke }

    struct Entry {
        Kind kind;
        string product;
        string version;
        bytes32 fileHash;     // sha-256 of the artifact; the file itself stays off chain
        address author;       // maintainer who submitted the entry
        uint64 timestamp;     // block time of submission
    }

    // the log: entries can only be pushed, never modified or removed
    Entry[] private _entries;

    // releaseId = keccak256(product, version) -> index of the publish entry
    mapping(bytes32 => uint256) private _publishIndex;
    // releaseId -> index of the revoke entry (only set after revocation)
    mapping(bytes32 => uint256) private _revokeIndex;

    event ReleasePublished(bytes32 indexed releaseId, string product, string version, bytes32 fileHash, address indexed author, uint256 entryIndex);
    event ReleaseRevoked(bytes32 indexed releaseId, bytes32 indexed fileHash, address indexed author, uint256 entryIndex);

    error DuplicateRelease();
    error ReleaseNotFound();
    error AlreadyRevoked();
    error ZeroHash();

    /// @notice keccak256(abi.encodePacked(product, version))
    function releaseIdOf(string calldata product, string calldata version) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(product, version));
    }

    /// @notice Append a publish entry. Maintainer only. Stores the file hash on chain.
    function publish(string calldata product, string calldata version, bytes32 fileHash)
        external
        onlyMaintainer
        returns (uint256)
    {
        if (fileHash == bytes32(0)) revert ZeroHash();
        bytes32 id = releaseIdOf(product, version);
        if (_publishIndex[id] != 0) revert DuplicateRelease();

        Entry memory e = Entry({
            kind: Kind.Publish,
            product: product,
            version: version,
            fileHash: fileHash,
            author: msg.sender,
            timestamp: uint64(block.timestamp)
        });
        _entries.push(e);
        uint256 idx = _entries.length - 1;
        _publishIndex[id] = idx + 1; // store 1-based so 0 means "not present"
        emit ReleasePublished(id, product, version, fileHash, msg.sender, idx);
        return idx;
    }

    /// @notice Append a revoke entry, marking a compromised release. Maintainer only.
    ///         Like the off-chain log, revocation is itself an appended entry, so the
    ///         revocation event is permanent and auditable.
    function revoke(string calldata product, string calldata version)
        external
        onlyMaintainer
        returns (uint256)
    {
        bytes32 id = releaseIdOf(product, version);
        uint256 pubIdx = _publishIndex[id];
        if (pubIdx == 0) revert ReleaseNotFound();
        if (_revokeIndex[id] != 0) revert AlreadyRevoked();

        Entry storage pub = _entries[pubIdx - 1];
        Entry memory e = Entry({
            kind: Kind.Revoke,
            product: product,
            version: version,
            fileHash: pub.fileHash,
            author: msg.sender,
            timestamp: uint64(block.timestamp)
        });
        _entries.push(e);
        uint256 idx = _entries.length - 1;
        _revokeIndex[id] = idx + 1;
        emit ReleaseRevoked(id, pub.fileHash, msg.sender, idx);
        return idx;
    }

    // ----------------------------------------------------------- read access

    /// @notice Total number of appended entries (publish + revoke).
    function entryCount() external view returns (uint256) {
        return _entries.length;
    }

    /// @notice Read one entry by its position in the log.
    function getEntry(uint256 index)
        external
        view
        returns (Kind kind, string memory product, string memory version, bytes32 fileHash, address author, uint64 timestamp)
    {
        if (index >= _entries.length) revert ReleaseNotFound();
        Entry storage e = _entries[index];
        return (e.kind, e.product, e.version, e.fileHash, e.author, e.timestamp);
    }

    /// @notice Look up a release by (product, version). Returns the entry index
    ///         and whether a revocation entry exists for it.
    function getRelease(string calldata product, string calldata version)
        external
        view
        returns (uint256 publishIndex, uint256 revokeIndex, bytes32 fileHash, bool revoked)
    {
        bytes32 id = releaseIdOf(product, version);
        uint256 p = _publishIndex[id];
        if (p == 0) revert ReleaseNotFound();
        uint256 r = _revokeIndex[id];
        return (p - 1, r == 0 ? type(uint256).max : r - 1, _entries[p - 1].fileHash, r != 0);
    }

    /// @notice Core verification: does sha-256 of my downloaded file match the
    ///         published hash, and is the release not revoked? Returns true only
    ///         when both hold. Anyone can call it; no role needed.
    function verifyDownload(string calldata product, string calldata version, bytes32 fileHash)
        external
        view
        returns (bool ok, bool revoked)
    {
        bytes32 id = releaseIdOf(product, version);
        uint256 p = _publishIndex[id];
        if (p == 0) return (false, false);
        revoked = _revokeIndex[id] != 0;
        ok = (_entries[p - 1].fileHash == fileHash) && !revoked;
    }
}
