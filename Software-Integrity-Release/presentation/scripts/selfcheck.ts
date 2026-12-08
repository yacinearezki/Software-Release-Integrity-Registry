// Self-check for the presentation's own crypto re-implementation.
import { leafHash, rootOf, inclusionProof, verifyInclusion, consistencyProof, verifyConsistency, nodeHash } from '../src/lib/merkle';
import { scenarios, honestRun } from '../src/lib/registry';

let inc = 0, incBad = 0, con = 0, conBad = 0, fails = 0;
const flip = (h: string) => (h[0] === '0' ? '1' : '0') + h.slice(1);
for (let n = 1; n <= 32; n++) {
  const leaves = Array.from({ length: n }, (_, i) => leafHash('entry ' + i));
  const root = rootOf(leaves);
  for (let i = 0; i < n; i++) {
    const p = inclusionProof(i, leaves);
    if (!verifyInclusion(leaves[i], i, n, p, root)) fails++; inc++;
    p.forEach((_, j) => { const q = [...p]; q[j] = flip(q[j]); if (verifyInclusion(leaves[i], i, n, q, root)) fails++; incBad++; });
  }
  for (let m = 1; m < n; m++) {
    const old = rootOf(leaves.slice(0, m));
    const p = consistencyProof(m, leaves);
    if (!verifyConsistency(m, n, old, root, p)) { fails++; console.log('cons fail', m, n); } con++;
    p.forEach((_, j) => { const q = [...p]; q[j] = flip(q[j]); if (verifyConsistency(m, n, old, root, q)) fails++; conBad++; });
    const rewritten = [...leaves]; rewritten[0] = leafHash('evil');
    if (verifyConsistency(m, n, old, rootOf(rewritten), consistencyProof(m, rewritten))) fails++;
  }
}
// RFC 6962 sanity: empty-tree hash, and 0x00/0x01 domain separation
console.log('empty root', rootOf([]).startsWith('e3b0c442'));
console.log('domain sep', leafHash(new Uint8Array(0)) !== nodeHash('', ''));
console.log({ inc, incBad, con, conBad, fails });
for (const s of scenarios) {
  const r = s.run();
  console.log(s.id, r.code, 'stage', r.failedAt, r.code === s.expectedCode && r.failedAt === s.expectedStage ? 'OK' : 'MISMATCH', 'size', r.logSize);
}
const h = honestRun(); console.log('honest', h.result.accepted, h.result.stages.map(x=>x.status).join(','));
console.log(h.result.stages.map(x=>x.detail).join('\n'));

// ---- ReleaseRegistry teaching model vs. the guide's Table 6 claims ----
import * as C from '../src/lib/contract';
{
  const A = C.ACCOUNTS, H = '0x' + 'ab'.repeat(32), H2 = '0x' + 'cd'.repeat(32), Z = '0x' + '0'.repeat(64);
  const checks: [string, boolean][] = [];
  const err = (r: C.CallResult) => (r.ok ? 'ok' : r.error);
  let s = C.deploy();
  checks.push(['deployer is admin + maintainer', s.admin === A.deployer.addr && s.maintainers.includes(A.deployer.addr)]);
  checks.push(['stranger publish → NotMaintainer', err(C.publish(s, A.stranger.addr, 'p', '1', H)) === 'NotMaintainer']);
  checks.push(['stranger revoke → NotMaintainer', err(C.revoke(s, A.stranger.addr, 'p', '1')) === 'NotMaintainer']);
  checks.push(['stranger grant → NotAdmin', err(C.grantMaintainer(s, A.stranger.addr, A.stranger.addr)) === 'NotAdmin']);
  checks.push(['admin cannot revoke itself', !C.revokeMaintainer(s, A.deployer.addr, A.deployer.addr).ok]);
  s = C.grantMaintainer(s, A.deployer.addr, A.alice.addr).state;
  let r = C.publish(s, A.alice.addr, 'p', '1', H); s = r.state;
  checks.push(['publish appends entry 0', r.ok && s.entries.length === 1 && s.entries[0].fileHash === H]);
  checks.push(['duplicate → DuplicateRelease', err(C.publish(s, A.alice.addr, 'p', '1', H2)) === 'DuplicateRelease']);
  checks.push(['zero hash → ZeroHash', err(C.publish(s, A.alice.addr, 'q', '1', Z)) === 'ZeroHash']);
  checks.push(['same version, other product ok', C.publish(s, A.alice.addr, 'q', '1', H).ok]);
  checks.push(['new version, same product ok', C.publish(s, A.alice.addr, 'p', '2', H).ok]);
  const v = (h: string) => (C.verifyDownload(s, 'p', '1', h) as { returns: string }).returns;
  checks.push(['verify genuine → ok', v(H) === '(ok: true, revoked: false)']);
  checks.push(['verify tampered → not ok', v(H2) === '(ok: false, revoked: false)']);
  checks.push(['verify unknown → not ok', (C.verifyDownload(s, 'x', '9', H) as { returns: string }).returns === '(ok: false, revoked: false)']);
  checks.push(['revoke unknown → ReleaseNotFound', err(C.revoke(s, A.alice.addr, 'x', '9')) === 'ReleaseNotFound']);
  const before = JSON.stringify(s.entries[0]);
  r = C.revoke(s, A.alice.addr, 'p', '1'); s = r.state;
  checks.push(['revoke appends, publish entry untouched', r.ok && s.entries.length === 2 && s.entries[1].kind === 'Revoke' && JSON.stringify(s.entries[0]) === before]);
  checks.push(['second revoke → AlreadyRevoked', err(C.revoke(s, A.alice.addr, 'p', '1')) === 'AlreadyRevoked']);
  checks.push(['verify revoked → (false, true)', v(H) === '(ok: false, revoked: true)']);
  s = C.revokeMaintainer(s, A.deployer.addr, A.alice.addr).state;
  checks.push(['revoked maintainer loses access', err(C.publish(s, A.alice.addr, 'z', '1', H)) === 'NotMaintainer']);
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`contract model: ${checks.length - bad.length}/${checks.length} documented behaviours`, bad.map(([n]) => n));
}
