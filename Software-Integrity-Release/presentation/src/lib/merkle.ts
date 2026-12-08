// RFC 6962 Merkle tree, written from the RFC text (Sections 2.1, 2.1.1, 2.1.2;
// verification algorithms as restated in RFC 9162 2.1.3.2 / 2.1.4.2).
// Odd nodes are PROMOTED, never duplicated: the split is always at the largest
// power of two strictly smaller than n.
import { bytesToHex, hexToBytes, sha256Bytes, toBytes } from './crypto';

/** LH(e) = SHA-256(0x00 || e) */
export function leafHash(data: string | Uint8Array): string {
  const d = toBytes(data);
  const out = new Uint8Array(d.length + 1);
  out[0] = 0x00;
  out.set(d, 1);
  return bytesToHex(sha256Bytes(out));
}

/** NH(l, r) = SHA-256(0x01 || l || r) */
export function nodeHash(leftHex: string, rightHex: string): string {
  const l = hexToBytes(leftHex);
  const r = hexToBytes(rightHex);
  const out = new Uint8Array(1 + l.length + r.length);
  out[0] = 0x01;
  out.set(l, 1);
  out.set(r, 1 + l.length);
  return bytesToHex(sha256Bytes(out));
}

/** largest power of two strictly less than n (n >= 2) */
export function splitPoint(n: number): number {
  let k = 1;
  while (k << 1 < n) k <<= 1;
  return k;
}

/** MTH over already-computed leaf hashes */
export function rootOf(leaves: string[]): string {
  const n = leaves.length;
  if (n === 0) return bytesToHex(sha256Bytes(new Uint8Array()));
  if (n === 1) return leaves[0];
  const k = splitPoint(n);
  return nodeHash(rootOf(leaves.slice(0, k)), rootOf(leaves.slice(k)));
}

/** PATH(m, D[n]) – audit path for leaf m */
export function inclusionProof(m: number, leaves: string[]): string[] {
  const n = leaves.length;
  if (n <= 1) return [];
  const k = splitPoint(n);
  if (m < k) return [...inclusionProof(m, leaves.slice(0, k)), rootOf(leaves.slice(k))];
  return [...inclusionProof(m - k, leaves.slice(k)), rootOf(leaves.slice(0, k))];
}

export function verifyInclusion(
  leaf: string,
  index: number,
  size: number,
  proof: string[],
  root: string,
): boolean {
  if (index >= size) return false;
  let fn = index;
  let sn = size - 1;
  let r = leaf;
  for (const p of proof) {
    if (sn === 0) return false;
    if (fn & 1 || fn === sn) {
      r = nodeHash(p, r);
      if (!(fn & 1)) while (!(fn & 1) && fn !== 0) { fn >>= 1; sn >>= 1; }
    } else {
      r = nodeHash(r, p);
    }
    fn >>= 1;
    sn >>= 1;
  }
  return sn === 0 && r === root;
}

function subproof(m: number, leaves: string[], b: boolean): string[] {
  const n = leaves.length;
  if (m === n) return b ? [] : [rootOf(leaves)];
  const k = splitPoint(n);
  if (m <= k) return [...subproof(m, leaves.slice(0, k), b), rootOf(leaves.slice(k))];
  return [...subproof(m - k, leaves.slice(k), false), rootOf(leaves.slice(0, k))];
}

/** PROOF(m, D[n]) – consistency proof between sizes m and n (0 < m <= n) */
export function consistencyProof(m: number, leaves: string[]): string[] {
  if (m <= 0 || m > leaves.length) return [];
  return subproof(m, leaves, true);
}

export function verifyConsistency(
  m: number,
  n: number,
  oldRoot: string,
  newRoot: string,
  proofIn: string[],
): boolean {
  if (m === n) return proofIn.length === 0 && oldRoot === newRoot;
  if (m <= 0 || m > n) return false;
  const proof = (m & (m - 1)) === 0 ? [oldRoot, ...proofIn] : [...proofIn];
  if (proof.length === 0) return false;
  let fn = m - 1;
  let sn = n - 1;
  while (fn & 1) { fn >>= 1; sn >>= 1; }
  let fr = proof[0];
  let sr = proof[0];
  for (const c of proof.slice(1)) {
    if (sn === 0) return false;
    if (fn & 1 || fn === sn) {
      fr = nodeHash(c, fr);
      sr = nodeHash(c, sr);
      if (!(fn & 1)) while (!(fn & 1) && fn !== 0) { fn >>= 1; sn >>= 1; }
    } else {
      sr = nodeHash(sr, c);
    }
    fn >>= 1;
    sn >>= 1;
  }
  return fr === oldRoot && sr === newRoot && sn === 0;
}

// ---------- layout helpers for the visualisation ----------

export interface TreeNode {
  id: string; // "lo-hi" (hi exclusive)
  lo: number;
  hi: number;
  height: number; // ceil(log2(size)); leaves = 0
  hash: string;
  left?: TreeNode;
  right?: TreeNode;
}

export function buildTree(leaves: string[], lo = 0): TreeNode {
  const n = leaves.length;
  const height = n <= 1 ? 0 : Math.ceil(Math.log2(n));
  if (n === 1) return { id: `${lo}-${lo + 1}`, lo, hi: lo + 1, height, hash: leaves[0] };
  const k = splitPoint(n);
  const left = buildTree(leaves.slice(0, k), lo);
  const right = buildTree(leaves.slice(k), lo + k);
  return { id: `${lo}-${lo + n}`, lo, hi: lo + n, height, hash: nodeHash(left.hash, right.hash), left, right };
}

/** ids of the ancestors of leaf i (path to root) and of the proof siblings */
export function proofNodeIds(root: TreeNode, i: number): { path: string[]; siblings: string[] } {
  const path: string[] = [];
  const siblings: string[] = [];
  let node: TreeNode | undefined = root;
  while (node) {
    path.push(node.id);
    if (!node.left || !node.right) break;
    if (i < node.right.lo) { siblings.push(node.right.id); node = node.left; }
    else { siblings.push(node.left.id); node = node.right; }
  }
  return { path, siblings };
}
