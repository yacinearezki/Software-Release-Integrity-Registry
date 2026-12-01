// spawns a registry server on a private port for the demo scripts and waits
// until it answers
import { spawn, execSync } from 'node:child_process';

export function startServer(port) {
  execSync('node scripts/seed.js', { stdio: 'ignore' });
  const child = spawn('node', ['server/index.js'], {
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  return child;
}

export async function waitForServer(port, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`http://localhost:${port}/api/sth`);
      if (res.ok) return res.json();
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`server on port ${port} did not come up`);
}

export function stopServer(child) {
  child.kill('SIGTERM');
}
