// end to end check of the browser-only flow: signup, key registration,
// publishing from a client that hashes and signs itself, revocation, and the
// seven stage pipeline before and after.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(process.cwd(), 'data', 'e2e-'));
process.env.REGISTRY_DATA_DIR = dir;
process.env.PORT = '3999';

// the scratch registry needs its own server keypair, pinned like in production
const { generateKeypair } = await import('../shared/crypto.js');
const serverKeys = generateKeypair();
fs.mkdirSync(path.join(dir, 'keys'), { recursive: true });
fs.writeFileSync(path.join(dir, 'keys', 'server.key'), serverKeys.privateKey);
fs.writeFileSync(path.join(dir, 'keys', 'server.pub'), serverKeys.publicKey);
process.env.REGISTRY_SERVER_PUBKEY = serverKeys.publicKey;

// shared modules read the env at import time, so import them only now
const { signEntry } = await import('../shared/crypto.js');
const { verifyFile } = await import('../shared/pipeline.js');
const { apiClient } = await import('../shared/api.js');

const server = spawn(process.execPath, ['server/index.js'], {
  env: process.env,
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 1200));

const base = 'http://localhost:3999';
const api = apiClient(base);
let failed = 0;

function check(name, cond) {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`);
  if (!cond) failed++;
}

try {
  // signup a fresh maintainer from "the browser"
  const kp = generateKeypair();
  const signupRes = await fetch(`${base}/api/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'carol', password: 'carol123' }),
  });
  const signupBody = await signupRes.json();
  check('signup returns 201 with a role', signupRes.status === 201
    && ['admin', 'maintainer'].includes(signupBody.role));

  const dup = await fetch(`${base}/api/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'carol', password: 'carol123' }),
  });
  check('duplicate signup is refused with 409', dup.status === 409);

  // login, session cookie kept for the following posts
  const loginRes = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'carol', password: 'carol123' }),
  });
  // skip a possible cookie-clearing header, keep only real session cookies
  const cookie = loginRes.headers.getSetCookie()
    .filter((c) => !/^registry\.sid=;/.test(c))
    .map((c) => c.split(';')[0])
    .join('; ');
  check('login works', loginRes.status === 200 && cookie.includes('registry.sid='));

  const me = await (await fetch(`${base}/api/me`, { headers: { cookie } })).json();
  check('me reports hasKey false before key registration', me.username === 'carol' && me.hasKey === false);

  // register the public key like the publish page does
  const keyRes = await fetch(`${base}/api/keys`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ publicKey: kp.publicKey }),
  });
  check('public key registration works', keyRes.status === 200);

  const me2 = await (await fetch(`${base}/api/me`, { headers: { cookie } })).json();
  check('me reports hasKey true after key registration', me2.hasKey === true);

  // publish: hash and sign exactly like the browser page does
  const bytes = new Uint8Array(fs.readFileSync('data/files/meshrelay-0.9.2.zip'));
  const entry = {
    project: 'e2e-app',
    version: '9.9.9',
    file_hash: (await import('../shared/crypto.js')).sha256Hex(bytes),
    author: 'carol',
    date: new Date().toISOString(),
  };
  const signature = signEntry(entry, kp.privateKey);

  const noAuth = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...entry, signature }),
  });
  check('publish without session is 401', noAuth.status === 401);

  const regRes = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...entry, signature }),
  });
  const reg = await regRes.json();
  if (regRes.status !== 201) console.log('register response:', regRes.status, JSON.stringify(reg));
  check('publish lands in the log with an index', regRes.status === 201 && typeof reg.index === 'number');
  if (!reg.entry) throw new Error('no entry returned, aborting');

  const dupReg = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...entry, signature }),
  });
  check('second publish of same project+version is 409', dupReg.status === 409);

  // seven stage pipeline says the release is safe
  const pin = { get: () => null, set: () => {} };
  const before = await verifyFile(bytes, api, pin);
  check('pipeline verdict before revocation is OK', before.ok && before.code === 'OK');

  // revoke through the same signed-body shape the page sends
  const revBody = {
    project: entry.project,
    version: entry.version,
    revoke: true,
    target_hash: reg.entry.hash,
    reason: 'e2e revocation',
    author: 'carol',
    date: new Date().toISOString(),
  };
  const revRes = await fetch(`${base}/api/revoke`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ ...revBody, signature: signEntry(revBody, kp.privateKey) }),
  });
  check('signed revocation is accepted', revRes.status === 201);

  const pin2 = { get: () => null, set: () => {} };
  const after = await verifyFile(bytes, api, pin2);
  check('pipeline verdict after revocation is REVOKED', !after.ok && after.code === 'REVOKED');
} finally {
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failed === 0 ? 'all e2e checks passed' : `${failed} e2e checks failed`);
process.exit(failed === 0 ? 0 : 1);
