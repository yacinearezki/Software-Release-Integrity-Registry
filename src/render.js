// shared dom rendering for verification stages, used by the verify page and
// the history detail panel
export function renderStages(container, stages) {
  container.innerHTML = '';
  for (const s of stages) {
    const row = document.createElement('div');
    row.className = `stage ${s.status}`;

    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = String(s.n);

    const body = document.createElement('div');
    body.className = 'body';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = s.title;
    const msg = document.createElement('div');
    msg.className = 'msg';
    msg.textContent = s.message;
    body.append(title, msg);

    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = s.status === 'pass' ? 'PASS' : 'FAIL';

    row.append(num, body, chip);
    container.appendChild(row);
  }
}

export function renderVerdict(container, result) {
  container.className = `verdict ${result.ok ? 'ok' : 'bad'}`;
  const head = document.createElement('div');
  head.className = 'head';
  head.textContent = result.ok ? 'SAFE TO USE' : 'DO NOT USE';
  const code = document.createElement('div');
  code.className = 'code';
  if (result.ok) {
    code.textContent = `all seven checks passed`;
  } else {
    code.textContent = `stopped at stage ${result.stages.length}: ${result.code}`;
  }
  container.replaceChildren(head, code);
}

export function renderPin(container, pin, onReset) {
  container.innerHTML = '';
  if (!pin) {
    const p = document.createElement('span');
    p.className = 'muted small';
    p.textContent = 'no pin yet, it is saved on the first verification';
    container.appendChild(p);
    return;
  }
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = 'root';
  const hash = document.createElement('span');
  hash.className = 'hash';
  hash.textContent = `${pin.root.slice(0, 24)}... ${pin.root.slice(-8)}`;
  const size = document.createElement('span');
  size.className = 'label';
  size.textContent = `size ${pin.size}`;
  const reset = document.createElement('button');
  reset.className = 'ghost';
  reset.textContent = 'Reset pin';
  reset.addEventListener('click', onReset);
  container.append(label, hash, size, reset);
}
