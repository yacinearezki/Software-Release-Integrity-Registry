import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sha256Hex, generateKeypair, signBytes, verifyBytes, signEntry, verifyEntrySignature,
} from '../shared/crypto.js';

// rfc 8032 section 7.1 vectors, quoted verbatim
const VECTORS = [
  {
    name: 'TEST 1',
    sk: '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    pk: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    msg: '',
    sig: 'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
  },
  {
    name: 'TEST 2',
    sk: '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
    pk: '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c',
    msg: '72',
    sig: '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  },
  {
    name: 'TEST 3',
    sk: 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7',
    pk: 'fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025',
    msg: 'af82',
    sig: '6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a',
  },
];

const hexToBytes = (h) => (h ? Uint8Array.from(h.match(/../g).map((b) => parseInt(b, 16))) : new Uint8Array(0));

for (const v of VECTORS) {
  test(`rfc 8032 ${v.name}: signing the message reproduces the standard signature`, () => {
    assert.equal(signBytes(hexToBytes(v.msg), v.sk), v.sig);
  });

  test(`rfc 8032 ${v.name}: verification accepts the standard signature`, () => {
    assert.equal(verifyBytes(v.sig, hexToBytes(v.msg), v.pk), true);
  });

  test(`rfc 8032 ${v.name}: a one-bit change in the message breaks verification`, () => {
    const bad = v.msg ? hexToBytes(v.msg) : hexToBytes('00');
    bad[bad.length - 1] ^= 1;
    assert.equal(verifyBytes(v.sig, bad, v.pk), false);
  });
}

test('sha256Hex matches the fips 180-4 example vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('keypair round trip: sign and verify', () => {
  const { privateKey, publicKey } = generateKeypair();
  const sig = signBytes('hello registry', privateKey);
  assert.equal(verifyBytes(sig, 'hello registry', publicKey), true);
  assert.equal(verifyBytes(sig, 'hello registry?', publicKey), false);
  assert.equal(verifyBytes(sig.slice(0, 120) + '0', 'hello registry', publicKey), false);
  assert.equal(verifyBytes('00'.repeat(64), 'hello registry', publicKey), false);
});

test('wrong public key does not verify', () => {
  const a = generateKeypair();
  const b = generateKeypair();
  const sig = signBytes('msg', a.privateKey);
  assert.equal(verifyBytes(sig, 'msg', b.publicKey), false);
});

test('signEntry ignores key insertion order', () => {
  const { privateKey } = generateKeypair();
  const s1 = signEntry({ project: 'app', version: '1.0', file_hash: 'aa' }, privateKey);
  const s2 = signEntry({ file_hash: 'aa', version: '1.0', project: 'app' }, privateKey);
  assert.equal(s1, s2);
});

test('verifyEntrySignature accepts an entry whose keys were reordered', () => {
  const { privateKey, publicKey } = generateKeypair();
  const entry = { project: 'app', version: '1.0', author: 'alice', date: '2026-01-01T00:00:00.000Z' };
  const sig = signEntry(entry, privateKey);
  const reordered = { date: entry.date, author: 'alice', version: '1.0', project: 'app' };
  assert.equal(verifyEntrySignature(reordered, sig, publicKey), true);
  const tampered = { ...entry, version: '1.1' };
  assert.equal(verifyEntrySignature(tampered, sig, publicKey), false);
});

test('signature and hash fields are excluded from signing bytes', () => {
  const { privateKey, publicKey } = generateKeypair();
  const clean = { project: 'app', version: '1.0' };
  const sig = signEntry(clean, privateKey);
  const stored = { ...clean, signature: 'ff'.repeat(64), hash: 'ee'.repeat(64) };
  assert.equal(verifyEntrySignature(stored, sig, publicKey), true);
});
