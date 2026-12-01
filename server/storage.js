import fs from 'node:fs';
import path from 'node:path';
import { canonicalize } from '../shared/canonical.js';
import { sha256Hex } from '../shared/crypto.js';

// every path comes from here so tests can point the registry at a scratch dir
export function dataDir() {
  return process.env.REGISTRY_DATA_DIR || path.resolve('data');
}

export function registryPath() {
  return path.join(dataDir(), 'registry.json');
}

export function filesDir() {
  return path.join(dataDir(), 'files');
}

export const GENESIS_PREV = '0'.repeat(64);

// entries are hashed and signed over the body minus signature/hash
export function entryBody(entry) {
  const { signature, hash, ...rest } = entry;
  return rest;
}

export function entryHash(entry) {
  return sha256Hex(canonicalize(entryBody(entry)));
}

export function loadLog() {
  const file = registryPath();
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '[]');
    return [];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // a corrupted registry is surfaced, never silently replaced
    throw new Error('registry.json is not valid json');
  }
}

function saveLog(log) {
  fs.mkdirSync(path.dirname(registryPath()), { recursive: true });
  fs.writeFileSync(registryPath(), JSON.stringify(log, null, 2));
}

// the only mutation the registry supports: compute the chain fields, push, save.
// there is no update, no delete, no splice; revocation is a new entry.
export function appendEntry(entry) {
  const log = loadLog();
  const clean = entryBody(entry);
  clean.prev = log.length ? log[log.length - 1].hash : GENESIS_PREV;
  clean.hash = entryHash(clean);
  const stored = entry.signature ? { ...clean, signature: entry.signature } : clean;
  log.push(stored);
  saveLog(log);
  return stored;
}

// attack helper used by the demo scripts: recompute prev/hash down the chain
// after someone edited history, the way a thorough attacker would
export function rebuildChain(log) {
  let prev = GENESIS_PREV;
  for (const entry of log) {
    const body = entryBody(entry);
    body.prev = prev;
    body.hash = entryHash(body);
    entry.prev = body.prev;
    entry.hash = body.hash;
    prev = entry.hash;
  }
  return log;
}

export function saveLogPublic(log) {
  saveLog(log);
}
