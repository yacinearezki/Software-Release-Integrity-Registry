import * as ed from '@noble/ed25519';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { canonicalize } from './canonical.js';

// noble-ed25519 v3 wants the hash function injected
ed.hashes.sha512 = sha512;

export { bytesToHex, hexToBytes };

const encoder = new TextEncoder();

export function toBytes(data) {
  if (typeof data === 'string') return encoder.encode(data);
  return data instanceof Uint8Array ? data : new Uint8Array(data);
}

// lowercase hex sha256 of a string or byte array
export function sha256Hex(data) {
  return bytesToHex(sha256(toBytes(data)));
}

export function sha256Bytes(data) {
  return sha256(toBytes(data));
}

export function generateKeypair() {
  const priv = crypto.getRandomValues(new Uint8Array(32));
  const pub = ed.getPublicKey(priv);
  return { privateKey: bytesToHex(priv), publicKey: bytesToHex(pub) };
}

export function publicKeyFromPrivate(privateKeyHex) {
  return bytesToHex(ed.getPublicKey(hexToBytes(privateKeyHex)));
}

export function signBytes(message, privateKeyHex) {
  return bytesToHex(ed.sign(toBytes(message), hexToBytes(privateKeyHex)));
}

export function verifyBytes(signatureHex, message, publicKeyHex) {
  try {
    return ed.verify(hexToBytes(signatureHex), toBytes(message), hexToBytes(publicKeyHex));
  } catch {
    return false;
  }
}

// the maintainer signs the release facts only; prev/hash are chain fields
// added by the registry, and the merkle leaf still commits to the full body
export function signingBytes(entry) {
  const { signature, hash, prev, ...rest } = entry;
  return encoder.encode(canonicalize(rest));
}

export function signEntry(entry, privateKeyHex) {
  return signBytes(signingBytes(entry), privateKeyHex);
}

export function verifyEntrySignature(entry, signatureHex, publicKeyHex) {
  return verifyBytes(signatureHex, signingBytes(entry), publicKeyHex);
}
