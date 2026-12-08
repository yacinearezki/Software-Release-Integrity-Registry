// Real primitives, computed live in the browser. These mirror the roles the
// project's shared/crypto.js and shared/canonical.js play (same library family:
// @noble/ed25519 for signatures), but this file is the presentation's own
// re-implementation for illustration, not the project's code.
import * as ed from '@noble/ed25519';
import { sha256 as nobleSha256, sha512 } from '@noble/hashes/sha2.js';

ed.hashes.sha512 = sha512;

const enc = new TextEncoder();

export const toBytes = (s: string | Uint8Array): Uint8Array =>
  typeof s === 'string' ? enc.encode(s) : s;

export const bytesToHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const hexToBytes = (h: string): Uint8Array => {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
};

export const sha256Bytes = (m: string | Uint8Array): Uint8Array => nobleSha256(toBytes(m));
export const sha256Hex = (m: string | Uint8Array): string => bytesToHex(sha256Bytes(m));

/** Canonical JSON: object keys sorted recursively, no whitespace (as documented). */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k])).join(',') + '}';
}

export interface Keypair {
  privateKey: string;
  publicKey: string;
}

/** Deterministic demo keypair (seeded) so the deck is reproducible. */
export function demoKeypair(label: string): Keypair {
  const priv = sha256Bytes('illustrative-demo-key:' + label);
  return { privateKey: bytesToHex(priv), publicKey: bytesToHex(ed.getPublicKey(priv)) };
}

/** Fresh random keypair, as the publish page does with crypto.getRandomValues. */
export function randomKeypair(): Keypair {
  const priv = crypto.getRandomValues(new Uint8Array(32));
  return { privateKey: bytesToHex(priv), publicKey: bytesToHex(ed.getPublicKey(priv)) };
}

export const signBytes = (message: string | Uint8Array, privHex: string): string =>
  bytesToHex(ed.sign(toBytes(message), hexToBytes(privHex)));

export function verifyBytes(sigHex: string, message: string | Uint8Array, pubHex: string): boolean {
  try {
    return ed.verify(hexToBytes(sigHex), toBytes(message), hexToBytes(pubHex));
  } catch {
    return false;
  }
}

export const short = (h: string, n = 8) => (h.length > n * 2 ? `${h.slice(0, n)}…${h.slice(-4)}` : h);
