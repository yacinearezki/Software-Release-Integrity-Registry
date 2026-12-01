import './style.css';
import { verifyFile } from '../shared/pipeline.js';
import { api } from './api.js';
import { pinStore } from './pin.js';
import { renderStages, renderVerdict, renderPin } from './render.js';

const dropzone = document.getElementById('dropzone');
const chosen = document.getElementById('chosen');
const stagesCard = document.getElementById('stages-card');
const stagesBox = document.getElementById('stages');
const verdictBox = document.getElementById('verdict');
const pinRow = document.getElementById('pinrow');
const input = dropzone.querySelector('input[type=file]');

function refreshPin() {
  renderPin(pinRow, pinStore.get(), () => {
    pinStore.clear();
    refreshPin();
  });
}
refreshPin();

async function handleFile(file) {
  chosen.textContent = `file: ${file.name} (${file.size} bytes)`;
  chosen.classList.remove('hidden');
  stagesCard.classList.remove('hidden');
  stagesBox.innerHTML = '';
  verdictBox.className = 'hidden';

  const bytes = new Uint8Array(await file.arrayBuffer());

  const seen = [];
  const result = await verifyFile(bytes, api, pinStore, (s) => {
    seen.push(s);
    renderStages(stagesBox, seen);
  });
  renderStages(stagesBox, result.stages);
  renderVerdict(verdictBox, result);
  verdictBox.classList.remove('hidden');
  refreshPin();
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
input.addEventListener('change', () => {
  if (input.files.length) handleFile(input.files[0]);
  input.value = '';
});
