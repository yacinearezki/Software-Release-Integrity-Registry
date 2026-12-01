// runs the api server and the vite dev server together for development
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));

// stop with a clear message if deps are not installed
try {
  require.resolve('express/package.json');
} catch {
  console.error('dependencies are missing. run "npm install" first.');
  process.exit(1);
}

// run vite's js entry directly with node, so we never spawn npx
// (spawn('npx') fails on windows because npx is a .cmd file)
let viteBin;
try {
  viteBin = join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
} catch {
  viteBin = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
}
if (!existsSync(viteBin)) {
  console.error('vite is missing. run "npm install" first.');
  process.exit(1);
}

// extra args like --open are forwarded to vite
const extra = process.argv.slice(2);

const procs = [
  ['api', process.execPath, ['server/index.js']],
  ['web', process.execPath, [viteBin, '--port', '5173', ...extra]],
];

const children = [];

function stop() {
  for (const c of children) c.kill('SIGTERM');
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

for (const [name, cmd, args] of procs) {
  const child = spawn(cmd, args, { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  const tag = `[${name}] `;
  const relay = (out, write) => {
    let buf = '';
    out.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      if (lines.length) write(lines.filter(Boolean).map((l) => tag + l).join('\n') + '\n');
    });
  };
  relay(child.stdout, process.stdout.write.bind(process.stdout));
  relay(child.stderr, process.stderr.write.bind(process.stderr));
  child.on('exit', (code) => {
    console.log(`${tag}exited with ${code}`);
    stop();
  });
}
