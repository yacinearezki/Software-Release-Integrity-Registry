// integration tests: seed a scratch registry, boot the real express app on an
// ephemeral port, and run the actual pipeline against it. env must be set
// before the dynamic imports below, because the storage layer and the pinned
// server key are read at call time.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'registry-test-'));
const keysDir = path.join(scratch, 'keys');
fs.mkdirSync(keysDir, { recursive: true });

process.env.REGISTRY_DATA_DIR = scratch;

const { canonicalize } = await import('../shared/canonical.js');
const { generateKeypair, sha256Hex, signBytes } = await import('../shared/crypto.js');

// a registry with its own key, pinned via env for the pipeline
const serverKeys = generateKeypair();
const aliceKeys = generateKeypair();
const bobKeys = generateKeypair();
process.env.REGISTRY_SERVER_PUBKEY = serverKeys.publicKey;
fs.writeFileSync(path.join(keysDir, 'server.key'), serverKeys.privateKey);
fs.writeFileSync(path.join(keysDir, 'server.pub'), serverKeys.publicKey);
fs.writeFileSync(path.join(keysDir, 'alice.key'), aliceKeys.privateKey);
fs.writeFileSync(path.join(keysDir, 'alice.pub'), aliceKeys.publicKey);
fs.writeFileSync(path.join(keysDir, 'bob.key'), bobKeys.privateKey);
fs.writeFileSync(path.join(keysDir, 'bob.pub'), bobKeys.publicKey);

const {
  hashPassword, loadUsers, saveUsers,
} = await import('../server/users.js');
const { appendEntry, loadLog, rebuildChain, saveLogPublic } = await import('../server/storage.js');
const { createApp } = await import('../server/app.js');
const { apiClient } = await import('../shared/api.js');
const { verifyFile, verifyEntry } = await import('../shared/pipeline.js');

// demo accounts
const users = [
  { username: 'admin', role: 'admin', passwordHash: hashPassword('admin123'), publicKey: '' },
  { username: 'alice', role: 'maintainer', passwordHash: hashPassword('alice123'), publicKey: aliceKeys.publicKey },
  { username: 'bob', role: 'maintainer', passwordHash: hashPassword('bob123'), publicKey: bobKeys.publicKey },
];
saveUsers(users);

// 12 releases
const PLAN = [
  ['sentinel-agent', ['1.0.0', '1.0.1', '1.1.0', '1.1.1']],
  ['vaultgate-cli', ['2.3.0', '2.3.1', '2.4.0', '2.4.1']],
  ['meshrelay', ['0.9.2', '0.9.3', '1.0.0', '1.0.1']],
];
fs.writeFileSync(path.join(scratch, 'registry.json'), '[]');
const filesDir = path.join(scratch, 'files');
fs.mkdirSync(filesDir, { recursive: true });

const fileBytesByName = {};
let i = 0;
for (const [project, versions] of PLAN) {
  for (const version of versions) {
    const author = i % 2 === 0 ? 'alice' : 'bob';
    const name = `${project}-${version}.zip`;
    const bytes = Buffer.concat([Buffer.from(`${name}\n`), crypto.randomBytes(400)]);
    fs.writeFileSync(path.join(filesDir, name), bytes);
    fileBytesByName[name] = bytes;
    const body = {
      project, version,
      file_hash: sha256Hex(bytes),
      author,
      date: new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString(),
    };
    const priv = author === 'alice' ? aliceKeys.privateKey : bobKeys.privateKey;
    appendEntry({ ...body, signature: signBytes(canonicalize(body), priv) });
    i++;
  }
}

const server = createApp().listen(0);
const port = server.address().port;
const api = apiClient(`http://localhost:${port}`);
after(() => {
  server.close();
  fs.rmSync(scratch, { recursive: true, force: true });
});

// in-memory pin
const pin = { sth: null, get: () => pin.sth, set: (s) => (pin.sth = s), clear: () => (pin.sth = null) };

async function pinCleanHead() {
  pin.set(await api.sth());
}

test('clean registry verifies end to end: all seven stages pass', async () => {
  await pinCleanHead();
  const r = await verifyFile(fileBytesByName['sentinel-agent-1.0.0.zip'], api, pin);
  assert.equal(r.ok, true);
  assert.equal(r.code, 'OK');
  assert.equal(r.stages.length, 7);
  assert.ok(r.stages.every((s) => s.status === 'pass'));
});

test('first use: the current tree head becomes the pin', async () => {
  pin.clear();
  const r = await verifyFile(fileBytesByName['sentinel-agent-1.0.1.zip'], api, pin);
  assert.equal(r.code, 'OK');
  assert.equal(pin.sth.size, 12);
  assert.ok(r.stages[5].message.includes('first use'));
});

test('a tampered download file stops at stage 1 with NO_MATCH', async () => {
  await pinCleanHead();
  const bytes = fileBytesByName['vaultgate-cli-2.3.0.zip'].slice();
  bytes[50] ^= 1;
  const r = await verifyFile(bytes, api, pin);
  assert.equal(r.code, 'NO_MATCH');
  assert.equal(r.ok, false);
});

test('a forged entry with the original signature stops at stage 2 with BAD_SIGNATURE', async () => {
  await pinCleanHead();
  const log = loadLog();
  const entry = log.find((e) => e.project === 'vaultgate-cli' && e.version === '2.3.1');
  entry.version = '9.9.9';
  saveLogPublic(log);
  const r = await verifyFile(fileBytesByName['vaultgate-cli-2.3.1.zip'], api, pin);
  assert.equal(r.code, 'BAD_SIGNATURE');
});

test('a revoked release stops at stage 3 with REVOKED and carries the reason', async () => {
  await pinCleanHead();
  const log = loadLog();
  const target = log.find((e) => e.project === 'vaultgate-cli' && e.version === '2.4.0');
  const body = {
    project: target.project,
    version: target.version,
    revoke: true,
    target_hash: target.hash,
    reason: 'compromised build machine',
    author: 'bob',
    date: new Date().toISOString(),
  };
  appendEntry({ ...body, signature: signBytes(canonicalize(body), bobKeys.privateKey) });
  const r = await verifyFile(fileBytesByName['vaultgate-cli-2.4.0.zip'], api, pin);
  assert.equal(r.code, 'REVOKED');
  assert.equal(r.revocation.reason, 'compromised build machine');
});

test('a removed entry, known from the history page, stops at stage 4 with NOT_IN_LOG', async () => {
  await pinCleanHead();
  const log = loadLog();
  const idx = log.findIndex((e) => e.project === 'vaultgate-cli' && e.version === '2.4.1');
  const [removed] = log.splice(idx, 1);
  saveLogPublic(log);
  const r = await verifyEntry(removed, idx, api, pin);
  assert.equal(r.code, 'NOT_IN_LOG');
});

test('a rewritten and re-signed log stops at stage 7 with LOG_REWRITTEN', async () => {
  await pinCleanHead();
  const log = loadLog();
  const idx = log.findIndex((e) => e.project === 'meshrelay' && e.version === '0.9.2');
  log[idx].file_hash = 'f'.repeat(64);
  rebuildChain(log);
  saveLogPublic(log);
  // legitimate traffic continues, the log grows past the pinned size
  const bytes = fileBytesByName['meshrelay-1.0.1.zip'];
  const body = {
    project: 'meshrelay', version: '1.1.0', file_hash: sha256Hex(bytes),
    author: 'alice', date: new Date().toISOString(),
  };
  appendEntry({ ...body, signature: signBytes(canonicalize(body), aliceKeys.privateKey) });
  const r = await verifyFile(fileBytesByName['meshrelay-1.0.1.zip'], api, pin);
  assert.equal(r.code, 'LOG_REWRITTEN');
});

test('a truncated log stops at stage 7 with LOG_SHRANK', async () => {
  await pinCleanHead();
  const log = loadLog();
  const keep = log.findIndex((e) => e.project === 'meshrelay' && e.version === '0.9.3') + 1;
  saveLogPublic(log.slice(0, keep));
  const r = await verifyFile(fileBytesByName['meshrelay-0.9.3.zip'], api, pin);
  assert.equal(r.code, 'LOG_SHRANK');
});

test('a fake tree head at the same size stops at stage 7 with SPLIT_VIEW', async () => {
  const sth = await api.sth();
  pin.set({ size: sth.size, root: 'ab'.repeat(32), timestamp: sth.timestamp, signature: sth.signature });
  const r = await verifyFile(fileBytesByName['sentinel-agent-1.0.0.zip'], api, pin);
  assert.equal(r.code, 'SPLIT_VIEW');
});

test('a re-keyed server is refused at stage 5 with BAD_STH', async () => {
  await pinCleanHead();
  const keyFile = path.join(keysDir, 'server.key');
  const pubFile = path.join(keysDir, 'server.pub');
  const backup = fs.readFileSync(keyFile);
  const backupPub = fs.readFileSync(pubFile);
  const attacker = generateKeypair();
  fs.writeFileSync(keyFile, attacker.privateKey);
  fs.writeFileSync(pubFile, attacker.publicKey);
  try {
    const r = await verifyFile(fileBytesByName['sentinel-agent-1.0.0.zip'], api, pin);
    assert.equal(r.code, 'BAD_STH');
  } finally {
    fs.writeFileSync(keyFile, backup);
    fs.writeFileSync(pubFile, backupPub);
  }
});

// ---- server-side checks ----

async function login(username, password) {
  const res = await fetch(`http://localhost:${port}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return { res, cookie };
}

test('login rejects a wrong password and accepts the right one', async () => {
  const bad = await login('alice', 'hunter2');
  assert.equal(bad.res.status, 401);
  const good = await login('alice', 'alice123');
  assert.equal(good.res.status, 200);
  const body = await good.res.json();
  assert.equal(body.role, 'maintainer');
});

test('registering without a session is rejected with 401', async () => {
  const bytes = fileBytesByName['sentinel-agent-1.0.0.zip'];
  const body = { project: 'x', version: '1', file_hash: sha256Hex(bytes), author: 'alice', date: new Date().toISOString() };
  const res = await fetch(`http://localhost:${port}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 401);
});

test('the server independently verifies the entry signature: a tampered one is refused', async () => {
  const { cookie } = await login('alice', 'alice123');
  const bytes = fileBytesByName['sentinel-agent-1.0.0.zip'];
  const body = { project: 'kite', version: '0.1.0', file_hash: sha256Hex(bytes), author: 'alice', date: new Date().toISOString() };
  const sig = signBytes(canonicalize(body), aliceKeys.privateKey);
  const res = await fetch(`http://localhost:${port}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...body, version: '0.2.0', signature: sig }),
  });
  assert.equal(res.status, 400);
});

test('registering as another maintainer is refused with 403', async () => {
  const { cookie } = await login('alice', 'alice123');
  const bytes = fileBytesByName['sentinel-agent-1.0.0.zip'];
  const body = { project: 'kite', version: '0.1.0', file_hash: sha256Hex(bytes), author: 'bob', date: new Date().toISOString() };
  const sig = signBytes(canonicalize(body), bobKeys.privateKey);
  const res = await fetch(`http://localhost:${port}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...body, signature: sig }),
  });
  assert.equal(res.status, 403);
});

test('a duplicate project + version is refused with 409', async () => {
  const { cookie } = await login('alice', 'alice123');
  const bytes = fileBytesByName['sentinel-agent-1.0.0.zip'];
  const body = { project: 'sentinel-agent', version: '1.0.0', file_hash: sha256Hex(bytes), author: 'alice', date: new Date().toISOString() };
  const sig = signBytes(canonicalize(body), aliceKeys.privateKey);
  const res = await fetch(`http://localhost:${port}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...body, signature: sig }),
  });
  assert.equal(res.status, 409);
});

test('a valid registration through the api lands in the log with hash and prev set', async () => {
  const { cookie } = await login('alice', 'alice123');
  const bytes = fileBytesByName['sentinel-agent-1.0.0.zip'];
  const body = { project: 'kite', version: '0.1.0', file_hash: sha256Hex(bytes), author: 'alice', date: new Date().toISOString() };
  const sig = signBytes(canonicalize(body), aliceKeys.privateKey);
  const res = await fetch(`http://localhost:${port}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...body, signature: sig }),
  });
  assert.equal(res.status, 201);
  const json = await res.json();
  assert.equal(json.index, loadLog().length - 1);
  assert.equal(json.entry.prev, loadLog()[json.index - 1].hash);
});

test('the new release verifies with the seven stage pipeline', async () => {
  await pinCleanHead();
  const r = await verifyFile(fileBytesByName['sentinel-agent-1.0.0.zip'], api, pin);
  assert.equal(r.code, 'OK');
});

test('admin can promote a user to maintainer, maintainers cannot', async () => {
  const admin = await login('admin', 'admin123');
  const res = await fetch(`http://localhost:${port}/api/promote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: admin.cookie },
    body: JSON.stringify({ username: 'admin' }),
  });
  assert.equal(res.status, 200);
  const asMaintainer = await login('alice', 'alice123');
  const res2 = await fetch(`http://localhost:${port}/api/promote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: asMaintainer.cookie },
    body: JSON.stringify({ username: 'admin' }),
  });
  assert.equal(res2.status, 403);
});
