// the clean path: verify a seeded release three times, showing how the pin
// starts empty, gets saved, and then proves the log grew
import fs from 'node:fs';
import { apiClient } from '../shared/api.js';
import { verifyFile } from '../shared/pipeline.js';
import { canonicalize } from '../shared/canonical.js';
import { sha256Hex, signBytes } from '../shared/crypto.js';
import { appendEntry } from '../server/storage.js';
import { startServer, waitForServer, stopServer } from './serverctl.js';

const PORT = 3124;
const api = apiClient(`http://localhost:${PORT}`);

// in-memory pin, same interface the browser keeps in localStorage
const pin = { sth: null, get: () => pin.sth, set: (s) => (pin.sth = s), clear: () => (pin.sth = null) };

function printResult(result) {
  for (const s of result.stages) {
    const mark = s.status === 'pass' ? '[ok]  ' : '[fail]';
    console.log(`${mark} stage ${s.n}: ${s.message}`);
  }
  console.log(result.ok ? '  verdict: SAFE TO USE\n' : `  verdict: DO NOT USE (${result.code})\n`);
}

const server = startServer(PORT);
try {
  const sth = await waitForServer(PORT);
  console.log(`registry up: size ${sth.size}, root ${sth.root.slice(0, 24)}...\n`);

  console.log('--- run 1: fresh client, no pin yet');
  const r1 = await verifyFile(fs.readFileSync('data/files/sentinel-agent-1.0.0.zip'), api, pin);
  printResult(r1);

  console.log('--- run 2: same client, pin exists, log unchanged');
  const r2 = await verifyFile(fs.readFileSync('data/files/sentinel-agent-1.0.1.zip'), api, pin);
  printResult(r2);

  console.log('--- run 3: bob registers a new release, the log grows by one');
  const bytes = fs.readFileSync('data/files/vaultgate-cli-2.3.0.zip');
  const body = {
    project: 'vaultgate-cli',
    version: '2.6.0',
    file_hash: sha256Hex(bytes),
    author: 'bob',
    date: new Date().toISOString(),
  };
  const signature = signBytes(canonicalize(body), fs.readFileSync('data/keys/bob.key', 'utf8').trim());
  const stored = appendEntry({ ...body, signature });
  console.log(`  appended entry at index ${r2.sth.size}: ${stored.project} ${stored.version}\n`);
  const r3 = await verifyFile(bytes, api, pin);
  printResult(r3);
  console.log('the consistency proof in stage 7 bridged the pinned root to the new root.');
} finally {
  stopServer(server);
}
