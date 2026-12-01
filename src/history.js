import './style.css';
import { verifyEntry } from '../shared/pipeline.js';
import { api } from './api.js';
import { renderStages, renderVerdict } from './render.js';

const tbody = document.getElementById('logbody');
const detail = document.getElementById('detail');
let log = [];

function statusTag(entry, revoked) {
  const span = document.createElement('span');
  if (entry.revoke) {
    span.className = 'tag bad';
    span.textContent = 'REVOCATION';
  } else {
    span.className = revoked ? 'tag bad' : 'tag ok';
    span.textContent = revoked ? 'REVOKED' : 'ACTIVE';
  }
  return span;
}

async function load() {
  log = await api.log();
  const revoked = new Set(log.filter((e) => e.revoke).map((e) => e.target_hash));
  tbody.innerHTML = '';
  log.forEach((entry, index) => {
    const tr = document.createElement('tr');
    tr.className = 'row';
    for (const text of [
      String(index),
      entry.project,
      entry.version || '-',
      entry.author,
      entry.date ? entry.date.slice(0, 10) : '-',
      entry.hash ? entry.hash.slice(0, 12) + '...' : '-',
    ]) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    const statusTd = document.createElement('td');
    statusTd.appendChild(statusTag(entry, revoked.has(entry.hash)));
    tr.appendChild(statusTd);
    tr.addEventListener('click', () => openDetail(index, entry, revoked.has(entry.hash)));
    tbody.appendChild(tr);
  });
}

async function openDetail(index, entry, revoked) {
  detail.innerHTML = '';

  const box = document.createElement('div');
  box.className = 'detail';

  const title = document.createElement('h2');
  title.textContent = `entry ${index} — ${entry.project} ${entry.version || ''}`;
  box.appendChild(title);

  const pre = document.createElement('pre');
  pre.textContent = JSON.stringify(entry, null, 2);
  box.appendChild(pre);

  // the inclusion proof the server hands out right now
  const proofLabel = document.createElement('p');
  proofLabel.className = 'small muted';
  proofLabel.style.marginTop = '12px';
  proofLabel.textContent = 'inclusion proof for this entry:';
  box.appendChild(proofLabel);
  const proofPre = document.createElement('pre');
  try {
    const proof = await api.inclusionProof(index);
    proofPre.textContent = JSON.stringify({ index: proof.index, size: proof.size, proof: proof.proof }, null, 2);
  } catch (err) {
    proofPre.textContent = `server returned an error: ${err.message}`;
  }
  box.appendChild(proofPre);

  if (!entry.revoke && entry.file_hash) {
    const dl = document.createElement('p');
    dl.className = 'small';
    dl.style.marginTop = '10px';
    dl.textContent = 'release file: ';
    const a = document.createElement('a');
    a.href = `/api/files/${entry.project}-${entry.version}.zip`;
    a.download = '';
    a.textContent = `download ${entry.project}-${entry.version}.zip`;
    dl.appendChild(a);
    box.appendChild(dl);
  }

  const actions = document.createElement('div');
  actions.style.marginTop = '12px';
  const verifyBtn = document.createElement('button');
  verifyBtn.textContent = 'Verify this entry (stages 2-5)';
  const stagesBox = document.createElement('div');
  stagesBox.style.marginTop = '10px';
  const verdictBox = document.createElement('div');
  verdictBox.style.marginTop = '10px';
  verifyBtn.addEventListener('click', async () => {
    verifyBtn.disabled = true;
    verifyBtn.textContent = 'verifying...';
    const seen = [];
    const result = await verifyEntry(entry, index, api, null, (s) => {
      seen.push(s);
      renderStages(stagesBox, seen);
    });
    renderStages(stagesBox, result.stages);
    renderVerdict(verdictBox, result);
    verifyBtn.disabled = false;
    verifyBtn.textContent = 'Verify this entry (stages 2-5)';
  });
  actions.appendChild(verifyBtn);
  box.append(actions, stagesBox, verdictBox);

  detail.appendChild(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

load();
