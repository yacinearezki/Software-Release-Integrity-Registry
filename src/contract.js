// On-chain mode: browser page that talks to the ReleaseRegistry smart contract
// through MetaMask (ethers v6, loaded from the CDN). Everything here mirrors the
// off-chain pages, but the source of truth is the contract on a local Hardhat
// network, so the same role checks and append-only guarantees are enforced by
// the contract itself, not by the UI.
import { BrowserProvider, Contract, formatBytes32String } from 'ethers';

const ARTIFACT = [
  'event ReleasePublished(bytes32 indexed releaseId, string product, string version, bytes32 fileHash, address indexed author, uint256 entryIndex)',
  'event ReleaseRevoked(bytes32 indexed releaseId, bytes32 indexed fileHash, address indexed author, uint256 entryIndex)',
  'function admin() view returns (address)',
  'function isMaintainer(address) view returns (bool)',
  'function entryCount() view returns (uint256)',
  'function getEntry(uint256 index) view returns (uint8 kind, string product, string version, bytes32 fileHash, address author, uint64 timestamp)',
  'function getRelease(string product, string version) view returns (uint256 publishIndex, uint256 revokeIndex, bytes32 fileHash, bool revoked)',
  'function verifyDownload(string product, string version, bytes32 fileHash) view returns (bool ok, bool revoked)',
  'function publish(string product, string version, bytes32 fileHash) returns (uint256)',
  'function revoke(string product, string version) returns (uint256)',
  'function grantMaintainer(address account)',
];

const $ = (id) => document.getElementById(id);
let provider = null;
let signer = null;
let contract = null;
let myAddress = null;

async function fileSha256(file) {
  // sha-256 in the browser via the Web Crypto API; result formatted as bytes32
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  $('pub-hash').textContent = hex.slice(0, 24) + '...';
  return '0x' + hex;
}

async function connect() {
  if (!window.ethereum) {
    $('net-status').textContent = 'MetaMask not found';
    return;
  }
  provider = new BrowserProvider(window.ethereum);
  await provider.send('eth_requestAccounts', []);
  const net = await provider.getNetwork();
  signer = await provider.getSigner();
  myAddress = await signer.getAddress();

  let cfg = {};
  try { cfg = await (await fetch('/src/contract-config.json')).json(); } catch { /* not deployed yet */ }
  if (!cfg.address) {
    $('net-status').textContent = `chain ${net.chainId} - contract not deployed`;
    return;
  }
  contract = new Contract(cfg.address, ARTIFACT, signer);
  $('contract-addr').textContent = cfg.address;
  $('net-status').textContent = `chain ${net.chainId} - connected`;
  $('my-addr').textContent = myAddress;

  const isMaint = await contract.isMaintainer(myAddress);
  const isAdmin = (await contract.admin()) === myAddress;
  $('my-role').textContent = isAdmin ? 'admin + maintainer' : isMaint ? 'maintainer' : 'user (view only)';
  $('btn-publish').disabled = !isMaint;
  $('btn-revoke').disabled = !isMaint;
  refreshLog();
}

async function publish() {
  if (!contract) return;
  const product = $('pub-product').value.trim();
  const version = $('pub-version').value.trim();
  const file = $('pub-file').files[0];
  if (!product || !version || !file) {
    $('pub-result').textContent = 'fill product, version and pick a file';
    return;
  }
  try {
    const hash = await fileSha256(file);
    const tx = await contract.publish(product, version, hash);
    $('pub-result').textContent = 'tx sent: ' + tx.hash;
    await tx.wait();
    $('pub-result').textContent = 'published on chain (entry appended)';
    refreshLog();
  } catch (e) {
    $('pub-result').textContent = 'failed: ' + shortError(e);
  }
}

async function revokeRelease() {
  if (!contract) return;
  try {
    const tx = await contract.revoke($('rev-product').value.trim(), $('rev-version').value.trim());
    $('rev-result').textContent = 'tx sent: ' + tx.hash;
    await tx.wait();
    $('rev-result').textContent = 'revoked on chain';
    refreshLog();
  } catch (e) {
    $('rev-result').textContent = 'failed: ' + shortError(e);
  }
}

async function verifyOnChain() {
  if (!contract) return;
  const product = $('ver-product').value.trim();
  const version = $('ver-version').value.trim();
  const file = $('ver-file').files[0];
  if (!product || !version || !file) {
    $('ver-result').textContent = 'fill product, version and pick a file';
    return;
  }
  try {
    const hash = await fileSha256(file);
    const [ok, revoked] = await contract.verifyDownload(product, version, hash);
    $('ver-result').textContent = ok
      ? 'VERIFIED: hash matches the on-chain entry and the release is not revoked'
      : revoked
        ? 'FAILED: release has been revoked'
        : 'FAILED: hash does not match the on-chain entry (or release unknown)';
  } catch (e) {
    $('ver-result').textContent = 'failed: ' + shortError(e);
  }
}

async function refreshLog() {
  if (!contract) return;
  const count = Number(await contract.entryCount());
  $('log-count').textContent = String(count);
  const body = $('log-body');
  body.textContent = '';
  for (let i = 0; i < count; i++) {
    const [kind, product, version, fileHash, author] = await contract.getEntry(i);
    const tr = document.createElement('tr');
    const cells = [
      String(i),
      Number(kind) === 0 ? 'publish' : 'revoke',
      product,
      version,
      fileHash.slice(0, 18) + '...',
      author.slice(0, 10) + '...',
    ];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c;
      if (i % 2 === 0) td.className = 'alt';
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

function shortError(e) {
  if (e && e.shortMessage) return e.shortMessage;
  const m = String(e && e.message ? e.message : e);
  const i = m.indexOf('\n');
  return i > 0 ? m.slice(0, i) : m.slice(0, 120);
}

$('btn-connect').addEventListener('click', connect);
$('btn-publish').addEventListener('click', publish);
$('btn-revoke').addEventListener('click', revokeRelease);
$('btn-verify').addEventListener('click', verifyOnChain);
$('btn-refresh').addEventListener('click', refreshLog);
