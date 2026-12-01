// rfc 6962 merkle tree, the same construction certificate transparency uses.
// leaf hash  = sha256(0x00 || data)
// node hash  = sha256(0x01 || left || right)
// empty tree = sha256() (hash of the empty string)
// the 0x00/0x01 prefixes give second preimage resistance: a leaf hash can
// never be replayed as an interior node or vice versa.
import { sha256Bytes, bytesToHex, hexToBytes } from './crypto.js';

const EMPTY_ROOT = sha256Bytes(new Uint8Array(0));

export const emptyRootHex = bytesToHex(EMPTY_ROOT);

function asBytes(h) {
  return typeof h === 'string' ? hexToBytes(h) : h;
}

function eq(a, b) {
  const x = asBytes(a), y = asBytes(b);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

export function leafHash(data) {
  const d = data instanceof Uint8Array ? data : new TextEncoder().encode(data);
  const out = new Uint8Array(d.length + 1);
  out[0] = 0x00;
  out.set(d, 1);
  return sha256Bytes(out);
}

function nodeHash(left, right) {
  const l = asBytes(left), r = asBytes(right);
  const out = new Uint8Array(1 + l.length + r.length);
  out[0] = 0x01;
  out.set(l, 1);
  out.set(r, 1 + l.length);
  return sha256Bytes(out);
}

// k: largest power of two strictly smaller than n
function split(n) {
  let k = 1;
  while (k * 2 < n) k *= 2;
  return k;
}

// merkle tree hash over an array of 32-byte leaf hashes
export function mth(leaves) {
  const n = leaves.length;
  if (n === 0) return EMPTY_ROOT;
  if (n === 1) return asBytes(leaves[0]);
  const k = split(n);
  return nodeHash(mth(leaves.slice(0, k)), mth(leaves.slice(k)));
}

export function rootHex(leaves) {
  return bytesToHex(mth(leaves));
}

// audit path (inclusion proof) for leaf m, rfc 6962 section 2.1.1
export function inclusionPath(leaves, m) {
  const n = leaves.length;
  if (n === 1) return [];
  const k = split(n);
  if (m < k) return [...inclusionPath(leaves.slice(0, k), m), mth(leaves.slice(k))];
  return [...inclusionPath(leaves.slice(k), m - k), mth(leaves.slice(0, k))];
}

// consistency proof between the first m leaves and all n leaves,
// rfc 6962 section 2.1.2 (subproof with the known/unknown flag).
// m = 0 is not covered by the rfc; convention is the proof is [root].
export function consistencyPath(leaves, m) {
  const n = leaves.length;
  if (m === 0) return [mth(leaves)];
  return subproof(leaves, m, true);
}

function subproof(leaves, m, b) {
  const n = leaves.length;
  if (m === n) return b ? [] : [mth(leaves)];
  const k = split(n);
  if (m <= k) return [...subproof(leaves.slice(0, k), m, b), mth(leaves.slice(k))];
  return [...subproof(leaves.slice(k), m - k, false), mth(leaves.slice(0, k))];
}

// verify an inclusion proof, rfc 9162 section 2.1.3.2 (same proof format as 6962)
export function verifyInclusion(leaf, index, size, path, root) {
  if (!Number.isInteger(index) || index < 0 || index >= size) return false;
  if (!Array.isArray(path)) return false;
  let fn = index, sn = size - 1;
  let r = asBytes(leaf);
  for (const p of path) {
    if (sn === 0) return false;
    if (fn & 1 || fn === sn) {
      r = nodeHash(p, r);
      if (!(fn & 1)) {
        while ((fn & 1) === 0 && fn > 0) { fn >>= 1; sn >>= 1; }
      }
    } else {
      r = nodeHash(r, p);
    }
    fn >>= 1; sn >>= 1;
  }
  return sn === 0 && eq(r, root);
}

// verify a consistency proof, rfc 9162 section 2.1.4.2 (same proof format as 6962)
export function verifyConsistency(oldRoot, newRoot, m, n, proof) {
  if (!Number.isInteger(m) || !Number.isInteger(n) || m < 0 || n < 0 || m > n) return false;
  if (!Array.isArray(proof)) return false;
  if (m === 0) {
    return proof.length === 1 && eq(proof[0], newRoot) && eq(oldRoot, EMPTY_ROOT);
  }
  if (m === n) return proof.length === 0 && eq(oldRoot, newRoot);
  if (proof.length === 0) return false;

  const path = proof.slice();
  if ((m & (m - 1)) === 0) path.unshift(oldRoot);

  let fn = m - 1, sn = n - 1;
  while (fn & 1) { fn >>= 1; sn >>= 1; }
  let fr = path[0], sr = path[0];
  for (const c of path.slice(1)) {
    if (sn === 0) return false;
    if (fn & 1 || fn === sn) {
      fr = nodeHash(c, fr);
      sr = nodeHash(c, sr);
      if (!(fn & 1)) {
        while ((fn & 1) === 0 && fn > 0) { fn >>= 1; sn >>= 1; }
      }
    } else {
      sr = nodeHash(sr, c);
    }
    fn >>= 1; sn >>= 1;
  }
  return eq(fr, oldRoot) && eq(sr, newRoot) && sn === 0;
}
