import { AnimatePresence, motion } from 'motion/react';
import { Check, RotateCcw, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Btn, CodeChip, Illustrative, Kicker, Slide, Tag, Title, ease } from '../components/ui';
import { bytesToHex, sha256Bytes } from '../lib/crypto';
import {
  ACCOUNTS, AccountKey, CallResult, ChainState, deploy, grantMaintainer, publish, revoke, revokeMaintainer, shortAddr, verifyDownload,
} from '../lib/contract';
import { releaseFile } from '../lib/registry';

type Fn = 'publish' | 'revoke' | 'verifyDownload' | 'grantMaintainer' | 'revokeRole';
type FileKind = 'genuine' | 'tampered' | 'zero';
type Tag_ = 'mod' | 'zero' | 'dup' | 'nf' | 'already' | 'write' | 'emit' | 'unknown' | 'cmp' | 'self';

const RELEASES: [string, string][] = [['sentinel-agent', '1.0.0'], ['lab-scheduler', '1.0.0'], ['club-website', '3.2.0']];

const hashFor = (product: string, version: string, kind: FileKind) => {
  if (kind === 'zero') return '0x' + '0'.repeat(64);
  const bytes = releaseFile(product, version).slice();
  if (kind === 'tampered') bytes[bytes.length - 2] ^= 0x01; // one byte flipped near the end
  return '0x' + bytesToHex(sha256Bytes(bytes));
};

const CODE: Record<Fn, { l: string; t?: Tag_ }[]> = {
  publish: [
    { l: 'modifier onlyMaintainer() {', t: 'mod' },
    { l: '  if (!isMaintainer[msg.sender]) revert NotMaintainer(); _; }', t: 'mod' },
    { l: '' },
    { l: 'function publish(string product, string version,' },
    { l: '    bytes32 fileHash) external onlyMaintainer' },
    { l: '    returns (uint256) {' },
    { l: '  if (fileHash == bytes32(0)) revert ZeroHash();', t: 'zero' },
    { l: '  bytes32 id = releaseIdOf(product, version);' },
    { l: '  if (_publishIndex[id] != 0) revert DuplicateRelease();', t: 'dup' },
    { l: '  _entries.push(e);          // append: no edit / delete path', t: 'write' },
    { l: '  _publishIndex[id] = _entries.length;   // 1-based, 0 = absent', t: 'write' },
    { l: '  emit ReleasePublished(id, product, version, fileHash, …);', t: 'emit' },
    { l: '}' },
  ],
  revoke: [
    { l: 'modifier onlyMaintainer() {', t: 'mod' },
    { l: '  if (!isMaintainer[msg.sender]) revert NotMaintainer(); _; }', t: 'mod' },
    { l: '' },
    { l: 'function revoke(string product, string version)' },
    { l: '    external onlyMaintainer returns (uint256) {' },
    { l: '  bytes32 id = releaseIdOf(product, version);' },
    { l: '  if (_publishIndex[id] == 0) revert ReleaseNotFound();', t: 'nf' },
    { l: '  if (_revokeIndex[id] != 0) revert AlreadyRevoked();', t: 'already' },
    { l: '  _entries.push(revokeEntry);  // revocation is itself an entry', t: 'write' },
    { l: '  _revokeIndex[id] = _entries.length;', t: 'write' },
    { l: '  emit ReleaseRevoked(id, pub.fileHash, msg.sender, idx);', t: 'emit' },
    { l: '}' },
  ],
  verifyDownload: [
    { l: '// view: no transaction, no role, anyone may call' },
    { l: 'function verifyDownload(string product, string version,' },
    { l: '    bytes32 fileHash) external view' },
    { l: '    returns (bool ok, bool revoked) {' },
    { l: '  bytes32 id = releaseIdOf(product, version);' },
    { l: '  uint256 p = _publishIndex[id];' },
    { l: '  if (p == 0) return (false, false);', t: 'unknown' },
    { l: '  revoked = _revokeIndex[id] != 0;', t: 'cmp' },
    { l: '  ok = (_entries[p - 1].fileHash == fileHash) && !revoked;', t: 'cmp' },
    { l: '}' },
  ],
  grantMaintainer: [
    { l: 'modifier onlyAdmin() {', t: 'mod' },
    { l: '  if (msg.sender != admin) revert NotAdmin(); _; }', t: 'mod' },
    { l: '' },
    { l: '// grantMaintainer(...) external onlyAdmin', t: 'write' },
    { l: '//   isMaintainer[who] = true', t: 'write' },
    { l: '' },
    { l: '// body not quoted in the guide: behaviour from its tests', t: undefined },
  ],
  revokeRole: [
    { l: 'modifier onlyAdmin() {', t: 'mod' },
    { l: '  if (msg.sender != admin) revert NotAdmin(); _; }', t: 'mod' },
    { l: '' },
    { l: '// admin revokes the maintainer role: onlyAdmin', t: 'write' },
    { l: '//   isMaintainer[who] = false  → access lost immediately', t: 'write' },
    { l: '//   the admin cannot revoke itself', t: 'self' },
    { l: '' },
    { l: '// body not quoted in the guide: behaviour from its tests' },
  ],
};

const FNS: { id: Fn; label: string; view?: boolean }[] = [
  { id: 'publish', label: 'publish' },
  { id: 'revoke', label: 'revoke' },
  { id: 'verifyDownload', label: 'verifyDownload', view: true },
  { id: 'grantMaintainer', label: 'grantMaintainer' },
  { id: 'revokeRole', label: 'revoke role' },
];

function initial(): ChainState {
  let s = deploy();
  s = grantMaintainer(s, ACCOUNTS.deployer.addr, ACCOUNTS.alice.addr).state;
  s = publish(s, ACCOUNTS.alice.addr, 'sentinel-agent', '1.0.0', hashFor('sentinel-agent', '1.0.0', 'genuine')).state;
  s = publish(s, ACCOUNTS.deployer.addr, 'club-website', '3.2.0', hashFor('club-website', '3.2.0', 'genuine')).state;
  return s;
}

const errTag: Record<string, Tag_> = { NotMaintainer: 'mod', NotAdmin: 'mod', ZeroHash: 'zero', DuplicateRelease: 'dup', ReleaseNotFound: 'nf', AlreadyRevoked: 'already', reverted: 'self' };

export default function Contract() {
  const [state, setState] = useState<ChainState>(initial);
  const [who, setWho] = useState<AccountKey>('stranger');
  const [fn, setFn] = useState<Fn>('publish');
  const [rel, setRel] = useState(1);
  const [file, setFile] = useState<FileKind>('genuine');
  const [last, setLast] = useState<{ fn: Fn; res: CallResult; n: number } | null>(null);

  const [product, version] = RELEASES[rel];
  const hash = useMemo(() => hashFor(product, version, file), [product, version, file]);
  const roleOf = (k: AccountKey) => {
    const a = ACCOUNTS[k].addr;
    return [state.admin === a && 'admin', state.maintainers.includes(a) && 'maintainer'].filter(Boolean) as string[];
  };

  const send = () => {
    const from = ACCOUNTS[who].addr;
    let res: CallResult;
    if (fn === 'publish') res = publish(state, from, product, version, hash);
    else if (fn === 'revoke') res = revoke(state, from, product, version);
    else if (fn === 'verifyDownload') res = verifyDownload(state, product, version, hash);
    else if (fn === 'grantMaintainer') res = grantMaintainer(state, from, ACCOUNTS.alice.addr);
    else res = revokeMaintainer(state, from, ACCOUNTS.alice.addr);
    setState(res.state);
    setLast({ fn, res, n: (last?.n ?? 0) + 1 });
  };

  const shown = last && last.fn === fn ? last.res : null;
  const hit: Tag_[] = !shown ? [] : !shown.ok ? [errTag[shown.error] ?? 'mod'] : shown.kind === 'view'
    ? [shown.detail === 'unknown release' ? 'unknown' : 'cmp'] : ['write', 'emit'];

  const needsRelease = fn === 'publish' || fn === 'revoke' || fn === 'verifyDownload';
  const needsFile = fn === 'publish' || fn === 'verifyDownload';
  const view = fn === 'verifyDownload';

  return (
    <Slide>
      <div className="flex items-center gap-5">
        <Kicker n={11}>ReleaseRegistry.sol · live model</Kicker>
        <Tag tone="lime">19 Hardhat tests in the project</Tag>
      </div>
      <Title className="text-[54px]">The contract itself rejects unauthorised callers.</Title>

      {/* ---------- left: transaction builder ---------- */}
      <div className="absolute left-[120px] top-[262px] w-[480px]">
        <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">msg.sender</div>
        <div className="mt-2 space-y-2">
          {(Object.keys(ACCOUNTS) as AccountKey[]).map((k) => {
            const roles = roleOf(k);
            return (
              <button
                key={k} type="button" onClick={() => setWho(k)}
                className={`w-full flex items-center gap-3 rounded-xl border px-4 h-[54px] text-left transition-colors ${who === k ? 'border-lime/70 bg-lime/6' : 'border-line-2 hover:border-paper/40'}`}
              >
                <span className="text-[20px] font-[520] w-[96px]">{ACCOUNTS[k].label}</span>
                <span className="font-mono text-[15px] text-mute flex-1">{shortAddr(ACCOUNTS[k].addr)}</span>
                {roles.length ? roles.map((r) => <Tag key={r} tone={r === 'admin' ? 'amber' : 'lime'}>{r}</Tag>) : <Tag>no role</Tag>}
              </button>
            );
          })}
        </div>

        <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute mt-6">Function</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {FNS.map((f) => (
            <button
              key={f.id} type="button" onClick={() => setFn(f.id)}
              className={`font-mono text-[17px] rounded-lg border px-3 py-1.5 transition-colors ${fn === f.id ? 'border-lime/70 text-lime bg-lime/8' : 'border-line-2 text-paper/85 hover:border-paper/40'}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-3 min-h-[150px]">
          {needsRelease && (
            <div>
              <div className="font-mono text-[14px] uppercase tracking-[0.14em] text-dim">product · version</div>
              <div className="mt-1.5 flex gap-2">
                {RELEASES.map(([p, v], i) => (
                  <button key={p} type="button" onClick={() => setRel(i)}
                    className={`rounded-lg border px-2.5 py-1 text-[16px] font-mono ${rel === i ? 'border-paper/60 text-paper' : 'border-line text-mute hover:border-paper/30'}`}>
                    {p} {v}
                  </button>
                ))}
              </div>
            </div>
          )}
          {needsFile && (
            <div>
              <div className="font-mono text-[14px] uppercase tracking-[0.14em] text-dim">fileHash = sha256(file)</div>
              <div className="mt-1.5 flex gap-2">
                {(['genuine', 'tampered', ...(fn === 'publish' ? ['zero'] : [])] as FileKind[]).map((k) => (
                  <button key={k} type="button" onClick={() => setFile(k)}
                    className={`rounded-lg border px-2.5 py-1 text-[16px] ${file === k ? (k === 'genuine' ? 'border-paper/60 text-paper' : 'border-threat/60 text-threat') : 'border-line text-mute hover:border-paper/30'}`}>
                    {k === 'genuine' ? 'genuine file' : k === 'tampered' ? 'one byte flipped' : 'bytes32(0)'}
                  </button>
                ))}
              </div>
              <div className="font-mono text-[15px] text-mute mt-1.5 truncate">{hash.slice(0, 18)}…{hash.slice(-6)}</div>
            </div>
          )}
          {!needsRelease && (
            <div className="text-[18px] text-mute leading-snug">
              target: <span className="text-paper">alice</span> <span className="font-mono text-[15px]">{shortAddr(ACCOUNTS.alice.addr)}</span>
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center gap-3">
          <Btn tone="primary" onClick={send}>{view ? 'Call (view)' : 'Send transaction'}</Btn>
          <Btn onClick={() => { setState(initial()); setLast(null); }}><RotateCcw size={18} /> Reset chain</Btn>
        </div>
      </div>

      {/* ---------- middle: source with the line that decided ---------- */}
      <div className="absolute left-[650px] top-[262px] w-[620px]">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">ReleaseRegistry.sol · abridged</span>
          <span className="font-mono text-[14px] text-dim">Solidity 0.8.24</span>
        </div>
        <div className="mt-2 rounded-xl border border-line bg-ink-2/70 py-3 h-[404px] overflow-hidden">
          {CODE[fn].map((c, i) => {
            const on = c.t && hit.includes(c.t);
            const bad = on && shown && !shown.ok;
            return (
              <div
                key={i}
                className={`font-mono text-[15.5px] leading-[29px] px-4 whitespace-pre transition-colors duration-300 border-l-2 ${
                  bad ? 'bg-threat/12 border-threat text-[#ffb3ad]' : on ? 'bg-lime/8 border-lime text-lime' : 'border-transparent text-paper/75'
                }`}
              >
                {c.l || ' '}
              </div>
            );
          })}
        </div>

        <div className="mt-4 h-[130px]">
          <AnimatePresence mode="wait">
            {shown ? (
              <motion.div key={last!.n} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }}>
                {!shown.ok ? (
                  <div className="flex items-start gap-3">
                    <X className="text-threat shrink-0 mt-1" size={26} />
                    <div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-[24px] font-[560] text-threat">Reverted</span>
                        <CodeChip code={shown.error === 'reverted' ? 'revert' : `${shown.error}()`} />
                      </div>
                      <div className="text-[18px] text-mute mt-1.5">{shown.detail}. No state changed; entryCount stays {shown.state.entries.length}.</div>
                    </div>
                  </div>
                ) : shown.kind === 'view' ? (
                  <div className="flex items-start gap-3">
                    {shown.returns.startsWith('(ok: true') ? <Check className="text-lime shrink-0 mt-1" size={26} /> : <X className="text-threat shrink-0 mt-1" size={26} />}
                    <div>
                      <div className="font-mono text-[22px]">returns <span className={shown.returns.startsWith('(ok: true') ? 'text-lime' : 'text-threat'}>{shown.returns}</span></div>
                      <div className="text-[18px] text-mute mt-1.5">{shown.detail} · free read, no transaction</div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <Check className="text-lime shrink-0 mt-1" size={26} />
                    <div className="min-w-0">
                      <div className="text-[24px] font-[560] text-lime">Mined in block {shown.state.block}</div>
                      <div className="font-mono text-[15px] text-paper/85 mt-1.5 truncate">{shown.event.startsWith('Release') ? `emit ${shown.event}` : shown.event}</div>
                      <div className="text-[17px] text-mute mt-1">{shown.detail}</div>
                    </div>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div key="idle" className="text-[19px] text-dim leading-snug" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                Try it: call <span className="font-mono text-mute">publish</span> as the stranger, then as alice; publish the same version twice; verify a flipped byte.
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ---------- right: on-chain state ---------- */}
      <div className="absolute left-[1320px] right-[120px] top-[262px]">
        <div className="flex items-end justify-between">
          <span className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">On-chain state</span>
          <span className="font-mono text-[14px] text-dim">chain 31337 · block {state.block}</span>
        </div>
        <div className="mt-2 flex items-baseline gap-3">
          <motion.span key={state.entries.length} className="text-[64px] font-[600] tracking-[-0.04em] leading-none tnum" initial={{ color: '#C8FF65' }} animate={{ color: '#F2F0E9' }} transition={{ duration: 1 }}>
            {state.entries.length}
          </motion.span>
          <span className="font-mono text-[17px] text-mute">entryCount() · only grows</span>
        </div>
        <div className="mt-3 text-[16px] text-mute leading-relaxed">
          <div>admin <span className="font-mono text-paper/85">{shortAddr(state.admin)}</span></div>
          <div>maintainers <span className="font-mono text-paper/85">{state.maintainers.map(shortAddr).join(' · ')}</span></div>
        </div>
        <div className="font-mono text-[14px] uppercase tracking-[0.14em] text-dim mt-4">_entries[] · append-only</div>
        <div className="mt-2 space-y-1.5 h-[372px] overflow-hidden flex flex-col">
          <AnimatePresence initial={false}>
            {state.entries.slice(-6).map((e, j) => {
              const i = state.entries.length - Math.min(6, state.entries.length) + j;
              return (
                <motion.div
                  key={i} layout
                  className={`rounded-lg border px-3 py-2 ${e.kind === 'Revoke' ? 'border-amber/40' : 'border-line-2'}`}
                  initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease }}
                >
                  <div className="flex items-center gap-2 text-[16px]">
                    <span className="font-mono text-dim w-[26px]">#{i}</span>
                    <span className={`font-mono text-[14px] uppercase tracking-[0.1em] ${e.kind === 'Revoke' ? 'text-amber' : 'text-lime'}`}>{e.kind}</span>
                    <span className="text-paper/90 truncate">{e.product} {e.version}</span>
                  </div>
                  <div className="font-mono text-[13.5px] text-mute pl-[34px] truncate">{e.fileHash.slice(0, 12)}… · {shortAddr(e.author)} · blk {e.block}</div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        <div className="mt-3"><Illustrative>teaching model of the contract · hashes computed live</Illustrative></div>
      </div>
    </Slide>
  );
}
