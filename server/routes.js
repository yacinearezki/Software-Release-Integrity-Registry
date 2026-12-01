import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { canonicalize } from '../shared/canonical.js';
import { verifyBytes } from '../shared/crypto.js';
import { inclusionPath, mth, consistencyPath } from '../shared/merkle.js';
import { loadLog, appendEntry, filesDir } from './storage.js';
import { requireAuth, requireRole } from './auth.js';
import { computeSth, logLeaves, serverPublicKeyHex } from './sth.js';
import { getUser, verifyPassword, hashPassword, loadUsers, saveUsers } from './users.js';

const HEX64 = /^[0-9a-f]{64}$/;
const SIG128 = /^[0-9a-f]{128}$/;
const toHex = (h) => Buffer.from(h).toString('hex');

export const routes = express.Router();

// ---- public reads ----

routes.get('/sth', (req, res) => {
  try {
    res.json(computeSth());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

routes.get('/log', (req, res) => {
  res.json(loadLog());
});

routes.get('/log/:project', (req, res) => {
  res.json(loadLog().filter((e) => e.project === req.params.project));
});

routes.get('/proof/inclusion/:index', (req, res) => {
  const log = loadLog();
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 0 || index >= log.length) {
    return res.status(404).json({ error: 'index out of range' });
  }
  const leaves = logLeaves(log);
  res.json({ index, size: log.length, proof: inclusionPath(leaves, index).map(toHex) });
});

routes.get('/proof/consistency', (req, res) => {
  const log = loadLog();
  const size = log.length;
  const from = Number(req.query.from);
  const to = Number(req.query.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to > size) {
    return res.status(400).json({ error: 'need 0 <= from <= to <= current size' });
  }
  if (from === to) return res.json({ from, to, proof: [] });
  const proof = from === 0
    ? [mth(logLeaves(log).slice(0, to))]
    : consistencyPath(logLeaves(log).slice(0, to), from);
  res.json({ from, to, proof: proof.map(toHex) });
});

routes.get('/maintainer/:username/pubkey', (req, res) => {
  const user = getUser(req.params.username);
  if (!user || !user.publicKey) return res.status(404).json({ error: 'no such maintainer' });
  res.json({ username: user.username, publicKey: user.publicKey });
});

routes.get('/server/pubkey', (req, res) => {
  res.json({ publicKey: serverPublicKeyHex() });
});

routes.get('/files/:name', (req, res) => {
  if (!/^[A-Za-z0-9._-]+$/.test(req.params.name)) {
    return res.status(400).json({ error: 'bad file name' });
  }
  const file = path.join(filesDir(), req.params.name);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'no such file' });
  res.sendFile(file);
});

// ---- auth ----

routes.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = getUser(String(username || ''));
  if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
    return res.status(401).json({ error: 'wrong username or password' });
  }
  req.session.user = { username: user.username, role: user.role };
  res.json({ username: user.username, role: user.role });
});

routes.post('/logout', (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

routes.get('/me', (req, res) => {
  if (!req.session || !req.session.user) return res.status(401).json({ error: 'not logged in' });
  const user = getUser(req.session.user.username);
  res.json({ ...req.session.user, hasKey: Boolean(user && user.publicKey) });
});

// account creation is open so the whole demo runs from the browser.
// the first account on a fresh registry becomes the admin.
routes.post('/signup', (req, res) => {
  const name = String((req.body || {}).username || '').trim();
  const pass = String((req.body || {}).password || '');
  if (!/^[a-zA-Z0-9_-]{2,24}$/.test(name)) {
    return res.status(400).json({ error: 'username must be 2-24 letters, digits, - or _' });
  }
  if (pass.length < 6) {
    return res.status(400).json({ error: 'password must be at least 6 characters' });
  }
  const all = loadUsers();
  if (all.some((u) => u.username.toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ error: 'username is taken' });
  }
  const role = all.length === 0 ? 'admin' : 'maintainer';
  all.push({ username: name, role, passwordHash: hashPassword(pass), publicKey: null });
  saveUsers(all);
  res.status(201).json({ username: name, role });
});

// attach a maintainer public key to the logged-in account. the matching
// private key never leaves the maintainer browser.
routes.post('/keys', requireAuth, (req, res) => {
  const publicKey = String((req.body || {}).publicKey || '').toLowerCase();
  if (!HEX64.test(publicKey)) {
    return res.status(400).json({ error: 'publicKey must be 64 hex chars' });
  }
  const all = loadUsers();
  const row = all.find((u) => u.username === req.session.user.username);
  if (!row) return res.status(401).json({ error: 'no such user' });
  row.publicKey = publicKey;
  saveUsers(all);
  res.json({ username: row.username, publicKey: row.publicKey });
});

// ---- maintainer writes ----

routes.post('/register', requireRole('maintainer', 'admin'), (req, res) => {
  const { project, version, file_hash, author, date, signature } = req.body || {};
  if (!project || !version || !file_hash || !author || !date || !signature) {
    return res.status(400).json({ error: 'entry missing fields' });
  }
  if (!HEX64.test(file_hash) || !SIG128.test(signature)) {
    return res.status(400).json({ error: 'file_hash must be 64 hex chars, signature 128' });
  }
  // you can only publish as yourself
  if (author !== req.session.user.username) {
    return res.status(403).json({ error: 'entry author does not match session user' });
  }
  // verify the signature ourselves, against the stored public key
  const user = getUser(author);
  if (!user || !user.publicKey) {
    return res.status(400).json({ error: 'author has no registered public key' });
  }
  const body = { project, version, file_hash, author, date };
  if (!verifyBytes(signature, Buffer.from(canonicalize(body), 'utf8'), user.publicKey)) {
    return res.status(400).json({ error: 'signature does not verify against maintainer key' });
  }
  // one registration per project + version
  const log = loadLog();
  if (log.some((e) => !e.revoke && e.project === project && e.version === version)) {
    return res.status(409).json({ error: `${project} ${version} is already registered` });
  }
  const stored = appendEntry({ ...body, signature });
  res.status(201).json({ index: log.length, entry: stored });
});

routes.post('/revoke', requireRole('maintainer', 'admin'), (req, res) => {
  const { target_hash, reason, date, signature } = req.body || {};
  if (!reason || !date || !HEX64.test(String(target_hash || '')) || !SIG128.test(String(signature))) {
    return res.status(400).json({ error: 'revocation missing fields' });
  }
  const log = loadLog();
  const target = log.find((e) => e.hash === target_hash);
  if (!target) return res.status(404).json({ error: 'target entry not in log' });
  // only the release author or an admin may revoke
  const user = getUser(req.session.user.username);
  const isAuthor = target.author === req.session.user.username;
  if (!isAuthor && req.session.user.role !== 'admin') {
    return res.status(403).json({ error: 'only the release author or an admin can revoke' });
  }
  const body = {
    project: target.project,
    version: target.version,
    revoke: true,
    target_hash,
    reason,
    author: req.session.user.username,
    date,
  };
  if (!user.publicKey || !verifyBytes(signature, Buffer.from(canonicalize(body), 'utf8'), user.publicKey)) {
    return res.status(400).json({ error: 'revocation signature does not verify' });
  }
  const stored = appendEntry({ ...body, signature });
  res.status(201).json({ index: log.length, entry: stored });
});

routes.post('/promote', requireRole('admin'), (req, res) => {
  const { username } = req.body || {};
  const all = loadUsers();
  const row = all.find((u) => u.username === String(username || ''));
  if (!row) return res.status(404).json({ error: 'no such user' });
  row.role = 'maintainer';
  saveUsers(all);
  res.json({ username: row.username, role: row.role });
});
