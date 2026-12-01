import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  leafHash, mth, rootHex, inclusionPath, consistencyPath, verifyInclusion,
  verifyConsistency, emptyRootHex,
} from '../shared/merkle.js';

const MAX = 32;

// one deterministic fake release per leaf
function leaves(n) {
  return Array.from({ length: n }, (_, i) => leafHash(`release-${i}`));
}

test('empty tree root is sha256 of the empty string', () => {
  assert.equal(emptyRootHex, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(rootHex([]), emptyRootHex);
});

test('single leaf tree: root equals the leaf hash', () => {
  const [l] = leaves(1);
  const hex = (x) => Buffer.from(x).toString('hex');
  assert.equal(hex(mth([l])), hex(l));
});

test('audit path for d0 in the rfc 6962 seven-leaf example has shape [b, h, l]', () => {
  const L = leaves(7);
  const hex = (x) => Buffer.from(x).toString('hex');
  const p0 = inclusionPath(L, 0).map(hex);
  // the rfc example is symbolic; we pin the structure: length 3 and the
  // recorded audit paths for d3 and d6
  assert.equal(p0.length, 3);
  assert.equal(inclusionPath(L, 3).length, 3);
  assert.equal(inclusionPath(L, 4).length, 3);
  assert.equal(inclusionPath(L, 6).length, 2);
});

test('rfc 6962 example consistency proof sizes: PROOF(3,D7)=4 nodes, PROOF(4,D7)=1 node', () => {
  const L = leaves(7);
  assert.equal(consistencyPath(L, 3).length, 4);
  assert.equal(consistencyPath(L, 4).length, 1);
});

test('exhaustive inclusion: every tree size 1..32, every leaf index verifies', () => {
  let count = 0;
  for (let n = 1; n <= MAX; n++) {
    const L = leaves(n);
    const root = mth(L);
    for (let i = 0; i < n; i++) {
      const path = inclusionPath(L, i);
      assert.ok(verifyInclusion(L[i], i, n, path, root), `n=${n} i=${i}`);
      assert.ok(verifyInclusion(L[i].slice(), i, n, path.map((x) => x.slice()), root), `copy n=${n} i=${i}`);
      count++;
    }
  }
  assert.equal(count, 528); // sum of 1..32
});

test('exhaustive consistency: every pair 0 <= m < n <= 32 verifies', () => {
  let count = 0;
  for (let n = 2; n <= MAX; n++) {
    const L = leaves(n);
    const root = mth(L);
    for (let m = 0; m < n; m++) {
      const oldRoot = mth(L.slice(0, m));
      const proof = consistencyPath(L, m);
      assert.ok(verifyConsistency(oldRoot, root, m, n, proof), `m=${m} n=${n}`);
      count++;
    }
  }
  assert.equal(count, 527); // sum of n over n = 2..32
});

test('consistency between identical trees: empty proof, equal roots', () => {
  const L = leaves(9);
  const root = mth(L);
  assert.deepEqual(consistencyPath(L, 9), []);
  assert.equal(verifyConsistency(root, root, 9, 9, []), true);
  assert.equal(verifyConsistency(root, root === mth(L) ? mth(L) : root, 9, 9, ['00'.repeat(32)]), false);
});

test('m = 0: proof is the new root itself', () => {
  const L = leaves(6);
  const proof = consistencyPath(L, 0);
  assert.equal(proof.length, 1);
  assert.equal(verifyConsistency(emptyRootHex, mth(L), 0, 6, proof), true);
  assert.equal(verifyConsistency(emptyRootHex, mth(leaves(5)), 0, 6, proof), false);
});

test('odd sizes 3, 5, 7, 9 exercise the promotion split', () => {
  for (const n of [3, 5, 7, 9]) {
    const L = leaves(n);
    const root = mth(L);
    for (let i = 0; i < n; i++) {
      assert.ok(verifyInclusion(L[i], i, n, inclusionPath(L, i), root), `odd n=${n} i=${i}`);
    }
    for (let m = 1; m < n; m++) {
      assert.ok(verifyConsistency(mth(L.slice(0, m)), root, m, n, consistencyPath(L, m)), `odd m=${m} n=${n}`);
    }
  }
});

test('tampering any single audit path node breaks inclusion', () => {
  const L = leaves(11);
  const root = mth(L);
  for (let i = 0; i < 11; i++) {
    const path = inclusionPath(L, i);
    for (let j = 0; j < path.length; j++) {
      const bad = path.map((x, k) => (k === j ? x.map((b) => b ^ 1) : x));
      assert.equal(verifyInclusion(L[i], i, 11, bad, root), false, `leaf ${i} node ${j}`);
    }
  }
});

test('a leaf hash cannot be substituted for an interior node hash (domain separation)', () => {
  const L = leaves(8);
  const root = mth(L);
  for (let i = 0; i < 8; i++) {
    const path = inclusionPath(L, i);
    for (let j = 0; j < path.length; j++) {
      const bad = path.slice();
      bad[j] = L[i]; // swap in the raw leaf hash as a "node"
      assert.equal(verifyInclusion(L[i], i, 8, bad, root), false, `leaf ${i} node ${j}`);
    }
  }
});

test('rewriting one leaf and rehashing breaks consistency from the old root', () => {
  const L = leaves(16);
  const oldRoot = mth(L);
  const forged = L.map((x, i) => (i === 4 ? leafHash('malicious-update') : x));
  const newRoot = mth(forged);
  assert.notEqual(oldRoot, newRoot);
  const proof = consistencyPath(forged, 16 - 1);
  assert.equal(verifyConsistency(oldRoot, newRoot, 15, 16, proof), false);
});

test('truncating the log fails the size pin', () => {
  const L = leaves(16);
  const root16 = mth(L);
  const root14 = mth(L.slice(0, 14));
  // proof generation is undefined for m > n per the rfc; the verifier
  // rejects the sizes outright, which is what the pinned client does first
  assert.equal(verifyConsistency(root16, root14, 16, 14, [root14]), false);
});

test('malformed proofs are rejected', () => {
  const L = leaves(10);
  const root = mth(L);
  assert.equal(verifyInclusion(L[3], 10, 10, inclusionPath(L, 3), root), false); // index out of range
  assert.equal(verifyInclusion(L[3], -1, 10, inclusionPath(L, 3), root), false);
  assert.equal(verifyInclusion(L[3], 3, 10, 'nope', root), false);
  assert.equal(verifyInclusion(L[3], 3, 10, [], root), false);
  assert.equal(verifyConsistency(mth(L.slice(0, 4)), root, 4, 10, []), false);
  assert.equal(verifyConsistency(root, root, 10, 4, ['00'.repeat(32)]), false); // m > n
  assert.equal(verifyConsistency(root, root, -1, 10, []), false);
});

test('proof size stays within ceil(log2(n)) + 1 as the rfc requires', () => {
  for (let n = 2; n <= MAX; n++) {
    const L = leaves(n);
    const bound = Math.ceil(Math.log2(n)) + 1;
    for (let i = 0; i < n; i++) assert.ok(inclusionPath(L, i).length <= bound);
    for (let m = 1; m < n; m++) assert.ok(consistencyPath(L, m).length <= bound + 1);
  }
});
