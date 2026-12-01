// eight attacks against the registry, in order of sophistication. each attack
// resets to a clean seeded log, pins the clean tree head like a returning
// client would, applies the attack, and runs the verification pipeline.
// every attack must end CAUGHT, each one with a different failure code.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { canonicalize } from '../shared/canonical.js';
import { generateKeypair, sha256Hex, signBytes } from '../shared/crypto.js';
import { apiClient } from '../shared/api.js';
import { verifyFile, verifyEntry } from '../shared/pipeline.js';
import { loadLog, saveLogPublic, rebuildChain, appendEntry } from '../server/storage.js';
import { startServer, waitForServer, stopServer } from './serverctl.js';

const PORT = 3123;
const api = apiClient(`http://localhost:${PORT}`);

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

// in-memory pin, the browser keeps the same thing in localStorage
const pin = { sth: null, get: () => pin.sth, set: (s) => (pin.sth = s), clear: () => (pin.sth = null) };

function reset() {
  spawnSync('node', ['scripts/seed.js'], { stdio: 'ignore' });
  pin.clear();
}

// a returning client: it pinned the clean tree head on an earlier visit
async function pinCleanHead() {
  pin.set(await api.sth());
}

let failures = 0;
const results = [];

async function attack(number, name, what, expected, run) {
  console.log(`\n--- attack ${number}: ${name}`);
  console.log(`${DIM}${what}${RESET}`);
  const result = await run();
  const caught = result === expected;
  const mark = caught ? `${GREEN}[CAUGHT]${RESET}` : `${RED}[MISSED]${RESET}`;
  console.log(`  pipeline says: ${result}${caught ? '' : `  (expected ${expected})`}`);
  console.log(`  ${mark} ${name} -> ${result}`);
  results.push({ number, name, expected, actual: result, caught });
  if (!caught) failures++;
}

const server = startServer(PORT);
try {
  await waitForServer(PORT);

  // ---------------------------------------------------------------- attack 1
  reset();
  await pinCleanHead();
  await attack(1, 'tampered download',
    'one byte of the release file vaultgate-cli-2.3.0.zip is flipped on disk',
    'NO_MATCH',
    async () => {
      const file = 'data/files/vaultgate-cli-2.3.0.zip';
      const bytes = fs.readFileSync(file);
      bytes[100] ^= 0x01;
      const r = await verifyFile(bytes, api, pin);
      return r.code;
    });

  // ---------------------------------------------------------------- attack 2
  reset();
  await pinCleanHead();
  await attack(2, 'forged entry, original signature kept',
    'the version field of entry 1 is rewritten in registry.json, the signature is left untouched',
    'BAD_SIGNATURE',
    async () => {
      const log = loadLog();
      log[1].version = '9.9.9';
      saveLogPublic(log);
      const r = await verifyFile(fs.readFileSync('data/files/sentinel-agent-1.0.1.zip'), api, pin);
      return r.code;
    });

  // ---------------------------------------------------------------- attack 3
  reset();
  await pinCleanHead();
  await attack(3, 'revoked release',
    'bob revokes his sentinel-agent 1.0.1 through the real /api/revoke endpoint',
    'REVOKED',
    async () => {
      const log = loadLog();
      const target = log[1];
      const login = await fetch(`http://localhost:${PORT}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'bob', password: 'bob123' }),
      });
      const cookies = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
      const body = {
        project: target.project,
        version: target.version,
        revoke: true,
        target_hash: target.hash,
        reason: 'build was signed with a stale toolchain',
        author: 'bob',
        date: new Date().toISOString(),
      };
      const signature = signBytes(canonicalize(body), fs.readFileSync('data/keys/bob.key', 'utf8').trim());
      const res = await fetch(`http://localhost:${PORT}/api/revoke`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: cookies },
        body: JSON.stringify({ ...body, signature }),
      });
      if (!res.ok) throw new Error(`revoke failed: ${res.status} ${await res.text()}`);
      const r = await verifyFile(fs.readFileSync('data/files/sentinel-agent-1.0.1.zip'), api, pin);
      return r.code;
    });

  // ---------------------------------------------------------------- attack 4
  reset();
  await pinCleanHead();
  await attack(4, 'entry removed from the log',
    'entry 3 is deleted from registry.json; the client still remembers the entry from the history page',
    'NOT_IN_LOG',
    async () => {
      const log = loadLog();
      const [removed] = log.splice(3, 1);
      saveLogPublic(log);
      // the history flow verifies an entry the client already knows, without
      // needing the file
      const r = await verifyEntry(removed, 3, api, pin);
      return r.code;
    });

  // ---------------------------------------------------------------- attack 5
  reset();
  await pinCleanHead();
  await attack(5, 'server re-keys itself and forges the tree head',
    'the server key pair on disk is replaced; the tree head is now signed by an attacker key',
    'BAD_STH',
    async () => {
      const keyFile = 'data/keys/server.key';
      const pubFile = 'data/keys/server.pub';
      const backup = fs.readFileSync(keyFile);
      const backupPub = fs.readFileSync(pubFile);
      const attacker = generateKeypair();
      fs.writeFileSync(keyFile, attacker.privateKey);
      fs.writeFileSync(pubFile, attacker.publicKey);
      try {
        const r = await verifyFile(fs.readFileSync('data/files/sentinel-agent-1.0.0.zip'), api, pin);
        return r.code;
      } finally {
        fs.writeFileSync(keyFile, backup);
        fs.writeFileSync(pubFile, backupPub);
      }
    });

  // ---------------------------------------------------------------- attack 6
  reset();
  await pinCleanHead();
  await attack(6, 'log rewrite, fully re-signed',
    'entry 12 has its file_hash replaced, the whole hash chain and the tree are recomputed, and one legitimate entry is appended, so the log grew 16 -> 17 with a valid server signature',
    'LOG_REWRITTEN',
    async () => {
      const log = loadLog();
      log[12].file_hash = 'f'.repeat(64);
      rebuildChain(log);
      saveLogPublic(log);
      // normal traffic continues on the compromised log
      const bytes = fs.readFileSync('data/files/meshrelay-1.0.0.zip');
      const body = {
        project: 'meshrelay',
        version: '1.1.0',
        file_hash: sha256Hex(bytes),
        author: 'alice',
        date: new Date().toISOString(),
      };
      const signature = signBytes(canonicalize(body), fs.readFileSync('data/keys/alice.key', 'utf8').trim());
      appendEntry({ ...body, signature });
      // verify an entry the attacker did not touch
      const r = await verifyFile(fs.readFileSync('data/files/meshrelay-1.0.1.zip'), api, pin);
      return r.code;
    });

  // ---------------------------------------------------------------- attack 7
  reset();
  await pinCleanHead();
  await attack(7, 'log rolled back',
    'registry.json is truncated to 14 entries, hiding the last two releases',
    'LOG_SHRANK',
    async () => {
      const log = loadLog();
      saveLogPublic(log.slice(0, 14));
      const r = await verifyFile(fs.readFileSync('data/files/meshrelay-0.9.3.zip'), api, pin);
      return r.code;
    });

  // ---------------------------------------------------------------- attack 8
  reset();
  await attack(8, 'split view',
    'a fake tree head at the same size is planted in the client pin, as if another view of the log had been served',
    'SPLIT_VIEW',
    async () => {
      const sth = await api.sth();
      pin.set({ size: sth.size, root: 'ab'.repeat(32), timestamp: sth.timestamp, signature: sth.signature });
      const r = await verifyFile(fs.readFileSync('data/files/sentinel-agent-1.0.0.zip'), api, pin);
      return r.code;
    });

  // summary
  console.log(`\n${'='.repeat(64)}`);
  for (const r of results) {
    const mark = r.caught ? `${GREEN}CAUGHT${RESET}` : `${RED}MISSED${RESET}`;
    console.log(`  attack ${r.number}  ${r.name.padEnd(38)} ${r.actual.padEnd(14)} ${mark}`);
  }
  console.log(`${'='.repeat(64)}`);
  console.log(failures === 0 ? `all 8 attacks caught, 0 missed` : `${failures} attack(s) MISSED, fix before demo`);
} finally {
  stopServer(server);
  // leave a clean registry behind
  spawnSync('node', ['scripts/seed.js'], { stdio: 'ignore' });
}
