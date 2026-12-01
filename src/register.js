import './style.css';
import {
  sha256Hex, generateKeypair, publicKeyFromPrivate, signEntry,
} from '../shared/crypto.js';
import { api } from './api.js';

const meBox = document.getElementById('me');
const keyState = document.getElementById('keystate');
const keyErr = document.getElementById('keyerr');
const genBtn = document.getElementById('gen');
const keyInput = document.getElementById('keyfile');
const dropKeyBtn = document.getElementById('drop');
const dlKeyBtn = document.getElementById('dlkey');
const projectIn = document.getElementById('project');
const versionIn = document.getElementById('version');
const dropzone = document.getElementById('dropzone');
const fileInput = dropzone.querySelector('input[type=file]');
const chosen = document.getElementById('chosen');
const pubErr = document.getElementById('puberr');
const pubOk = document.getElementById('pubok');
const publishBtn = document.getElementById('publish');
const targetSel = document.getElementById('target');
const reasonIn = document.getElementById('reason');
const revErr = document.getElementById('reverr');
const revOk = document.getElementById('revok');
const revokeBtn = document.getElementById('revoke');

let user = null;
let privKey = null;
let releaseFile = null; // { name, bytes }
let mine = []; // my active releases, for the revoke dropdown

const privStoreKey = () => `registry-privkey:${user.username}`;

function showErr(box, msg) {
  box.textContent = msg;
  box.classList.remove('hidden');
}

function hideErr(box) {
  box.classList.add('hidden');
}

function disableAll() {
  for (const el of [genBtn, publishBtn, revokeBtn, targetSel, reasonIn, projectIn, versionIn, dropKeyBtn, dlKeyBtn]) {
    el.disabled = true;
  }
}

async function init() {
  try {
    user = await api.me();
  } catch {
    meBox.innerHTML = '<span class="muted small">not logged in, <a href="./login.html">log in</a> to publish</span>';
    keyState.innerHTML = '<span class="muted small">log in to manage your key</span>';
    disableAll();
    return;
  }

  meBox.innerHTML = '';
  const span = document.createElement('span');
  span.className = 'small';
  span.textContent = `logged in as ${user.username} (role: ${user.role})`;
  const out = document.createElement('button');
  out.className = 'ghost';
  out.textContent = 'Log out';
  out.addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST' });
    location.href = './login.html';
  });
  meBox.append(span, out);

  privKey = localStorage.getItem(privStoreKey());
  renderKeyState();
  refreshRevokeList();
}

// shows the local private key state and the public key registered server side
async function renderKeyState() {
  hideErr(keyErr);
  dropKeyBtn.classList.toggle('hidden', !privKey);
  dlKeyBtn.classList.toggle('hidden', !privKey);

  let serverKey = null;
  try {
    serverKey = (await api.maintainerPubkey(user.username)).publicKey;
  } catch {
    serverKey = null;
  }

  keyState.innerHTML = '';
  const rows = document.createElement('div');
  rows.className = 'small';

  const local = document.createElement('div');
  if (privKey) {
    const pub = publicKeyFromPrivate(privKey);
    local.innerHTML = `private key loaded in this browser, public key <span class="hash">${pub.slice(0, 16)}...${pub.slice(-8)}</span>`;
  } else {
    local.innerHTML = '<span class="muted">no private key in this browser yet</span>';
  }
  rows.appendChild(local);

  const server = document.createElement('div');
  server.style.marginTop = '4px';
  if (serverKey) {
    server.innerHTML = `server has your public key <span class="hash">${serverKey.slice(0, 16)}...${serverKey.slice(-8)}</span>`;
  } else {
    server.innerHTML = '<span class="muted">no public key registered on the server yet</span>';
  }
  rows.appendChild(server);

  // a mismatch would make every signature fail, say so up front
  if (privKey && serverKey && publicKeyFromPrivate(privKey) !== serverKey) {
    const warn = document.createElement('div');
    warn.style.color = 'var(--bad)';
    warn.style.marginTop = '4px';
    warn.textContent = 'the local private key does not match the public key registered on the server';
    rows.appendChild(warn);
  }

  keyState.appendChild(rows);
}

async function saveKey(privateKeyHex) {
  privKey = privateKeyHex;
  localStorage.setItem(privStoreKey(), privateKeyHex);
  const pub = publicKeyFromPrivate(privateKeyHex);
  try {
    await api.setKey(pub);
  } catch (e) {
    showErr(keyErr, e.message);
    return;
  }
  renderKeyState();
}

genBtn.addEventListener('click', () => {
  const kp = generateKeypair();
  saveKey(kp.privateKey);
});

// a key file is just a text file containing the 64 hex chars of the private key
keyInput.addEventListener('change', async () => {
  if (!keyInput.files.length) return;
  const text = (await keyInput.files[0].text()).trim();
  keyInput.value = '';
  if (!/^[0-9a-f]{64}$/.test(text)) {
    showErr(keyErr, 'key file must contain exactly 64 hex characters (the private key)');
    return;
  }
  saveKey(text);
});

dropKeyBtn.addEventListener('click', () => {
  localStorage.removeItem(privStoreKey());
  privKey = null;
  renderKeyState();
});

// same file format the import expects, so the key can move between browsers
// or machines; it is a backup of a secret, treat the download accordingly
dlKeyBtn.addEventListener('click', () => {
  const blob = new Blob([privKey + '\n'], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${user.username}-maintainer.key`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// filename like meshrelay-1.1.0.zip prefills the project and version fields
function prefillFromName(name) {
  const m = name.match(/^(.+?)-(\d+\.\d+\.\d+)(\.\w+)?$/);
  if (!m) return;
  if (!projectIn.value.trim()) projectIn.value = m[1];
  if (!versionIn.value.trim()) versionIn.value = m[2];
}

async function handleFile(file) {
  chosen.textContent = `file: ${file.name} (${file.size} bytes)`;
  chosen.classList.remove('hidden');
  prefillFromName(file.name);
  releaseFile = { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('drag');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag');
  if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', () => {
  if (fileInput.files.length) handleFile(fileInput.files[0]);
  fileInput.value = '';
});

publishBtn.addEventListener('click', async () => {
  hideErr(pubErr);
  pubOk.classList.add('hidden');

  const project = projectIn.value.trim();
  const version = versionIn.value.trim();
  if (!privKey) return showErr(pubErr, 'generate or import your maintainer key first');
  if (!project || !version) return showErr(pubErr, 'project and version are required');
  if (!releaseFile) return showErr(pubErr, 'choose the release file to register');

  publishBtn.disabled = true;
  publishBtn.textContent = 'hashing and signing...';

  try {
    const entry = {
      project,
      version,
      file_hash: sha256Hex(releaseFile.bytes),
      author: user.username,
      date: new Date().toISOString(),
    };
    const signature = signEntry(entry, privKey);
    const r = await api.register({ ...entry, signature });
    pubOk.innerHTML = '';
    const ok = document.createElement('div');
    ok.textContent = `appended at log index ${r.index}`;
    const link = document.createElement('div');
    link.style.marginTop = '4px';
    const a = document.createElement('a');
    a.href = './history.html';
    a.textContent = `entry hash ${r.entry.hash.slice(0, 24)}... open in history`;
    link.appendChild(a);
    pubOk.append(ok, link);
    pubOk.classList.remove('hidden');
    projectIn.value = '';
    versionIn.value = '';
    chosen.classList.add('hidden');
    releaseFile = null;
    refreshRevokeList();
  } catch (e) {
    showErr(pubErr, e.message);
  } finally {
    publishBtn.disabled = false;
    publishBtn.textContent = 'Sign and publish';
  }
});

async function refreshRevokeList() {
  const log = await api.log();
  const revoked = new Set(log.filter((e) => e.revoke).map((e) => e.target_hash));
  mine = log.filter((e) => !e.revoke && e.author === user.username && !revoked.has(e.hash));
  targetSel.innerHTML = '';
  if (!mine.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = 'you have no active releases to revoke';
    targetSel.appendChild(o);
    return;
  }
  for (const e of mine) {
    const o = document.createElement('option');
    o.value = e.hash;
    o.textContent = `${e.project} ${e.version} — ${e.hash.slice(0, 12)}...`;
    targetSel.appendChild(o);
  }
}

revokeBtn.addEventListener('click', async () => {
  hideErr(revErr);
  revOk.classList.add('hidden');

  const reason = reasonIn.value.trim();
  if (!privKey) return showErr(revErr, 'generate or import your maintainer key first');
  if (!targetSel.value) return showErr(revErr, 'nothing selected');
  if (!reason) return showErr(revErr, 'a reason is required, it becomes part of the log');

  const target = mine.find((e) => e.hash === targetSel.value);
  revokeBtn.disabled = true;
  revokeBtn.textContent = 'signing...';

  try {
    const body = {
      project: target.project,
      version: target.version,
      revoke: true,
      target_hash: target.hash,
      reason,
      author: user.username,
      date: new Date().toISOString(),
    };
    const signature = signEntry(body, privKey);
    const r = await api.revoke({ ...body, signature });
    revOk.textContent = `revocation appended at log index ${r.index}`;
    revOk.classList.remove('hidden');
    reasonIn.value = '';
    refreshRevokeList();
  } catch (e) {
    showErr(revErr, e.message);
  } finally {
    revokeBtn.disabled = false;
    revokeBtn.textContent = 'Sign and revoke';
  }
});

init();
