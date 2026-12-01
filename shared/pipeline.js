// seven stage verification pipeline, shared by the browser and the tests.
// every stage either passes or stops with a specific failure code.
//
//   1 NO_MATCH      hash of the local file matches no registry entry
//   2 BAD_SIGNATURE maintainer signature does not cover the entry as stored
//   3 REVOKED       a later log entry revokes this release
//   4 NOT_IN_LOG    inclusion proof fails against the signed tree head
//   5 BAD_STH       signed tree head is not signed by the pinned server key
//   6 (first use)   no pin yet, the current STH becomes the pin
//   7 LOG_SHRANK / SPLIT_VIEW / LOG_REWRITTEN
//                   the log the client sees is not an extension of the log
//                   the client pinned last time
import { canonicalize } from './canonical.js';
import { sha256Hex, verifyBytes, verifyEntrySignature } from './crypto.js';
import { leafHash, verifyInclusion, verifyConsistency } from './merkle.js';
import { SERVER_PUBLIC_KEY } from './config.js';

export const CODES = [
  'OK', 'NO_MATCH', 'BAD_SIGNATURE', 'REVOKED', 'NOT_IN_LOG',
  'BAD_STH', 'LOG_SHRANK', 'SPLIT_VIEW', 'LOG_REWRITTEN',
];

const STAGE_TITLES = [
  'hash the local file and match it against the registry',
  'verify the maintainer signature over the entry',
  'check the log for a revocation of this entry',
  'verify the inclusion proof against the signed tree head',
  'verify the signed tree head against the pinned server key',
  'load the pinned tree head',
  'prove the current log extends the pinned one',
];

function stage(n, status, message) {
  return { n, title: STAGE_TITLES[n - 1], status, message };
}

function entryBody(entry) {
  const { signature, hash, ...rest } = entry;
  return rest;
}

// api: { sth, log, inclusionProof, consistencyProof, maintainerPubkey, serverPubkey }
// pinStore: { get, set, clear }
// onStage (optional): called with each completed stage, for live rendering
export async function verifyFile(fileBytes, api, pinStore, onStage) {
  const stages = [];
  const record = (n, status, message) => {
    const s = stage(n, status, message);
    stages.push(s);
    if (onStage) onStage(s);
    return status === 'fail';
  };

  // stage 1: hash the file, find the matching entry
  const fileHash = sha256Hex(fileBytes);
  const log = await api.log();
  const entry = log.find((e) => !e.revoke && e.file_hash === fileHash);
  if (!entry) {
    record(1, 'fail', `sha256 ${fileHash.slice(0, 16)}... matches no registry entry`);
    return { ok: false, code: 'NO_MATCH', stages, fileHash };
  }
  record(1, 'pass', `matched ${entry.project} ${entry.version} by ${entry.author}`);

  // stage 2: maintainer signature over the canonical entry body
  let pub;
  try {
    pub = (await api.maintainerPubkey(entry.author)).publicKey;
  } catch {
    record(2, 'fail', `maintainer ${entry.author} has no registered public key`);
    return { ok: false, code: 'BAD_SIGNATURE', stages, entry };
  }
  if (!verifyEntrySignature(entry, entry.signature, pub)) {
    record(2, 'fail', `signature over the entry does not verify for ${entry.author}`);
    return { ok: false, code: 'BAD_SIGNATURE', stages, entry };
  }
  record(2, 'pass', `ed25519 signature verified against ${entry.author} public key`);

  // stage 3: revocation
  const revocation = log.find((e) => e.revoke && e.target_hash === entry.hash);
  if (revocation) {
    record(3, 'fail', `revoked by ${revocation.author}: ${revocation.reason}`);
    return { ok: false, code: 'REVOKED', stages, entry, revocation };
  }
  record(3, 'pass', 'no revocation entry points at this release');

  // stage 4: inclusion proof against the signed tree head
  const sth = await api.sth();
  const index = log.indexOf(entry);
  const proof = await api.inclusionProof(index);
  const leaf = leafHash(canonicalize(entryBody(entry)));
  if (!verifyInclusion(leaf, index, sth.size, proof.proof, sth.root)) {
    record(4, 'fail', `leaf at index ${index} does not reconstruct the tree head root`);
    return { ok: false, code: 'NOT_IN_LOG', stages, entry, sth };
  }
  record(4, 'pass', `entry is inside the tree of size ${sth.size} (rfc 6962 proof)`);

  // stage 5: the tree head must be signed by the pinned server key
  const served = await api.serverPubkey();
  if (served.publicKey !== SERVER_PUBLIC_KEY) {
    record(5, 'fail', 'server is serving a different public key than the pinned one');
    return { ok: false, code: 'BAD_STH', stages, entry, sth };
  }
  const sthSig = canonicalize({ root: sth.root, size: sth.size, timestamp: sth.timestamp });
  if (!verifyBytes(sth.signature, sthSig, SERVER_PUBLIC_KEY)) {
    record(5, 'fail', 'tree head signature does not verify with the pinned server key');
    return { ok: false, code: 'BAD_STH', stages, entry, sth };
  }
  record(5, 'pass', 'tree head signature verified (server key pinned out of band)');

  // stage 6: load or initialize the pin
  let pin = pinStore.get();
  if (!pin) {
    pinStore.set(sth);
    pin = sth;
    record(6, 'pass', 'first use here, pinned root saved');
  } else {
    record(6, 'pass', `pinned root ${pin.root.slice(0, 16)}... at size ${pin.size}`);
  }

  // stage 7: the current log must extend the pinned one
  if (pin.size > sth.size) {
    record(7, 'fail', `pinned size ${pin.size} is larger than current size ${sth.size}`);
    return { ok: false, code: 'LOG_SHRANK', stages, entry, sth, pin };
  }
  if (pin.size === sth.size && pin.root !== sth.root) {
    record(7, 'fail', 'same size, different root: two versions of history exist');
    return { ok: false, code: 'SPLIT_VIEW', stages, entry, sth, pin };
  }
  if (pin.size < sth.size) {
    const cproof = await api.consistencyProof(pin.size, sth.size);
    if (!verifyConsistency(pin.root, sth.root, pin.size, sth.size, cproof.proof)) {
      record(7, 'fail', `consistency proof from size ${pin.size} to ${sth.size} does not bridge the pinned root`);
      return { ok: false, code: 'LOG_REWRITTEN', stages, entry, sth, pin };
    }
    record(7, 'pass', `log grew ${pin.size} -> ${sth.size} and the growth extends the pinned root`);
  } else {
    record(7, 'pass', 'log unchanged since the pinned tree head');
  }

  pinStore.set(sth);
  return { ok: true, code: 'OK', stages, entry, sth, pin };
}

// used by the history page and by the demo for the "entry removed" attack:
// same pipeline minus stage 1, for an entry the client already knows
export async function verifyEntry(entry, index, api, pinStore, onStage) {
  const stages = [];
  const record = (n, status, message) => {
    const s = stage(n, status, message);
    stages.push(s);
    if (onStage) onStage(s);
    return status === 'fail';
  };

  const pub = (await api.maintainerPubkey(entry.author)).publicKey;
  if (!verifyEntrySignature(entry, entry.signature, pub)) {
    record(2, 'fail', `signature over the entry does not verify for ${entry.author}`);
    return { ok: false, code: 'BAD_SIGNATURE', stages, entry };
  }
  record(2, 'pass', `ed25519 signature verified against ${entry.author} public key`);

  const log = await api.log();
  const revocation = log.find((e) => e.revoke && e.target_hash === entry.hash);
  if (revocation) {
    record(3, 'fail', `revoked by ${revocation.author}: ${revocation.reason}`);
    return { ok: false, code: 'REVOKED', stages, entry, revocation };
  }
  record(3, 'pass', 'no revocation entry points at this release');

  const sth = await api.sth();
  const proof = await api.inclusionProof(index);
  const leaf = leafHash(canonicalize(entryBody(entry)));
  if (!verifyInclusion(leaf, index, sth.size, proof.proof, sth.root)) {
    record(4, 'fail', `leaf for this entry does not reconstruct the tree head root`);
    return { ok: false, code: 'NOT_IN_LOG', stages, entry, sth };
  }
  record(4, 'pass', `entry is inside the tree of size ${sth.size} (rfc 6962 proof)`);

  const served = await api.serverPubkey();
  if (served.publicKey !== SERVER_PUBLIC_KEY) {
    record(5, 'fail', 'server is serving a different public key than the pinned one');
    return { ok: false, code: 'BAD_STH', stages, entry, sth };
  }
  const sthSig = canonicalize({ root: sth.root, size: sth.size, timestamp: sth.timestamp });
  if (!verifyBytes(sth.signature, sthSig, SERVER_PUBLIC_KEY)) {
    record(5, 'fail', 'tree head signature does not verify with the pinned server key');
    return { ok: false, code: 'BAD_STH', stages, entry, sth };
  }
  record(5, 'pass', 'tree head signature verified (server key pinned out of band)');

  return { ok: true, code: 'OK', stages, entry, sth };
}
