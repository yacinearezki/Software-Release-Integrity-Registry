import fs from 'node:fs';
import path from 'node:path';
import { canonicalize } from '../shared/canonical.js';
import { signBytes } from '../shared/crypto.js';
import { loadLog, entryBody, dataDir } from './storage.js';
import { leafHash, rootHex } from '../shared/merkle.js';

export function serverKeypairPath() {
  return {
    priv: path.join(dataDir(), 'keys', 'server.key'),
    pub: path.join(dataDir(), 'keys', 'server.pub'),
  };
}

export function serverPublicKeyHex() {
  const { pub } = serverKeypairPath();
  if (!fs.existsSync(pub)) throw new Error('server public key missing, run npm run seed');
  return fs.readFileSync(pub, 'utf8').trim();
}

function serverPrivateKeyHex() {
  const { priv } = serverKeypairPath();
  if (!fs.existsSync(priv)) throw new Error('server private key missing, run npm run seed');
  return fs.readFileSync(priv, 'utf8').trim();
}

// leaf data is the canonical entry body, the same bytes the maintainer signed
export function logLeaves(log) {
  return log.map((entry) => leafHash(Buffer.from(canonicalize(entryBody(entry)), 'utf8')));
}

export function currentRootHex(log = loadLog()) {
  return rootHex(logLeaves(log));
}

// computed fresh on every request; a class project does not need caching
export function computeSth() {
  const log = loadLog();
  const size = log.length;
  const root = currentRootHex(log);
  const timestamp = Date.now();
  const signature = signBytes(canonicalize({ root, size, timestamp }), serverPrivateKeyHex());
  return { size, root, timestamp, signature };
}
