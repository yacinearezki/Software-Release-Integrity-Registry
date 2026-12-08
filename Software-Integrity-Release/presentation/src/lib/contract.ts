// In-browser model of ReleaseRegistry.sol, re-implemented from the abridged
// source and the behaviour documented in the Complete Guide (ch. 13, Table 6).
// It is a TEACHING MODEL, not the EVM: it reproduces the role gates, the
// custom errors, the append-only entries array and the 1-based index mappings.
// File hashes are real SHA-256 values computed in the browser.

export type Address = string;

/** Hardhat's well-known local test accounts (#0, #1, #2) */
export const ACCOUNTS = {
  deployer: { label: 'deployer', addr: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', note: 'Hardhat account #0' },
  alice: { label: 'alice', addr: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', note: 'Hardhat account #1' },
  stranger: { label: 'stranger', addr: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', note: 'Hardhat account #2' },
} as const;
export type AccountKey = keyof typeof ACCOUNTS;

export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export type ContractErrorName = 'NotAdmin' | 'NotMaintainer' | 'ZeroHash' | 'DuplicateRelease' | 'ReleaseNotFound' | 'AlreadyRevoked';

export interface ChainEntry {
  kind: 'Publish' | 'Revoke';
  product: string;
  version: string;
  fileHash: string; // 0x-prefixed 32 bytes
  author: Address;
  block: number;
}

export interface ChainState {
  admin: Address;
  maintainers: Address[];
  entries: ChainEntry[];
  publishIndex: Record<string, number>; // 1-based, absent = 0
  revokeIndex: Record<string, number>;
  block: number;
}

export type CallResult =
  | { ok: true; kind: 'tx'; state: ChainState; event: string; detail: string }
  | { ok: true; kind: 'view'; state: ChainState; returns: string; detail: string }
  | { ok: false; state: ChainState; error: ContractErrorName | string; detail: string };

/** stands in for keccak256(product, version): only equality matters here */
const idOf = (product: string, version: string) => `${product}\u0000${version}`;

export function deploy(): ChainState {
  // the deployer becomes admin and maintainer (Table 6, roles group)
  return { admin: ACCOUNTS.deployer.addr, maintainers: [ACCOUNTS.deployer.addr], entries: [], publishIndex: {}, revokeIndex: {}, block: 1 };
}

const revert = (state: ChainState, error: ContractErrorName | string, detail: string): CallResult => ({ ok: false, state, error, detail });
const isMaint = (s: ChainState, a: Address) => s.maintainers.includes(a);

export function publish(s: ChainState, from: Address, product: string, version: string, fileHash: string): CallResult {
  if (!isMaint(s, from)) return revert(s, 'NotMaintainer', 'onlyMaintainer: msg.sender holds no maintainer role');
  if (/^0x0+$/.test(fileHash)) return revert(s, 'ZeroHash', 'fileHash == bytes32(0)');
  const id = idOf(product, version);
  if (s.publishIndex[id]) return revert(s, 'DuplicateRelease', `${product} ${version} already has a publish entry`);
  const block = s.block + 1;
  const entries = [...s.entries, { kind: 'Publish' as const, product, version, fileHash, author: from, block }];
  return {
    ok: true, kind: 'tx',
    state: { ...s, entries, publishIndex: { ...s.publishIndex, [id]: entries.length }, block },
    event: `ReleasePublished(id, "${product}", "${version}", fileHash, ${shortAddr(from)}, ${entries.length - 1})`,
    detail: `_entries.push(e) · _publishIndex[id] = ${entries.length}`,
  };
}

export function revoke(s: ChainState, from: Address, product: string, version: string): CallResult {
  if (!isMaint(s, from)) return revert(s, 'NotMaintainer', 'onlyMaintainer: msg.sender holds no maintainer role');
  const id = idOf(product, version);
  const p = s.publishIndex[id];
  if (!p) return revert(s, 'ReleaseNotFound', `no publish entry for ${product} ${version}`);
  if (s.revokeIndex[id]) return revert(s, 'AlreadyRevoked', `${product} ${version} was already revoked`);
  const block = s.block + 1;
  const pub = s.entries[p - 1];
  const entries = [...s.entries, { kind: 'Revoke' as const, product, version, fileHash: pub.fileHash, author: from, block }];
  return {
    ok: true, kind: 'tx',
    state: { ...s, entries, revokeIndex: { ...s.revokeIndex, [id]: entries.length }, block },
    event: `ReleaseRevoked(id, fileHash, ${shortAddr(from)}, ${entries.length - 1})`,
    detail: `publish entry #${p - 1} untouched · revoke entry appended`,
  };
}

/** view: no transaction, no gas, anyone can call it */
export function verifyDownload(s: ChainState, product: string, version: string, fileHash: string): CallResult {
  const id = idOf(product, version);
  const p = s.publishIndex[id];
  if (!p) return { ok: true, kind: 'view', state: s, returns: '(ok: false, revoked: false)', detail: 'unknown release' };
  const revoked = !!s.revokeIndex[id];
  const ok = s.entries[p - 1].fileHash === fileHash && !revoked;
  const why = revoked ? 'release is revoked' : ok ? 'hash matches the publish entry' : 'hash differs from the publish entry';
  return { ok: true, kind: 'view', state: s, returns: `(ok: ${ok}, revoked: ${revoked})`, detail: why };
}

export function grantMaintainer(s: ChainState, from: Address, who: Address): CallResult {
  if (from !== s.admin) return revert(s, 'NotAdmin', 'onlyAdmin: msg.sender is not the admin');
  if (isMaint(s, who)) return { ok: true, kind: 'tx', state: { ...s, block: s.block + 1 }, event: 'role unchanged', detail: `${shortAddr(who)} already a maintainer` };
  return { ok: true, kind: 'tx', state: { ...s, maintainers: [...s.maintainers, who], block: s.block + 1 }, event: 'maintainer role granted', detail: `isMaintainer[${shortAddr(who)}] = true` };
}

export function revokeMaintainer(s: ChainState, from: Address, who: Address): CallResult {
  if (from !== s.admin) return revert(s, 'NotAdmin', 'onlyAdmin: msg.sender is not the admin');
  if (who === s.admin) return revert(s, 'reverted', 'the admin cannot revoke itself, so a maintainer always remains');
  return { ok: true, kind: 'tx', state: { ...s, maintainers: s.maintainers.filter((m) => m !== who), block: s.block + 1 }, event: 'maintainer role revoked', detail: `isMaintainer[${shortAddr(who)}] = false · access lost immediately` };
}
