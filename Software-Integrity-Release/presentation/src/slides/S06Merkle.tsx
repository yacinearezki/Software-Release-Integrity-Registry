import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Btn, CodeChip, Illustrative, Kicker, Slide, Title, ease } from '../components/ui';
import { layoutTree } from '../components/treeLayout';
import { TreeNode, buildTree, consistencyProof, inclusionProof, proofNodeIds, rootOf, splitPoint, verifyConsistency, verifyInclusion } from '../lib/merkle';
import { Entry, leafOf, seedLog } from '../lib/registry';

/** ids of the nodes that make up PROOF(m, D[lo:hi]) — mirrors SUBPROOF */
function consistencyIds(m: number, lo: number, hi: number, b: boolean): string[] {
  const n = hi - lo;
  if (m === n) return b ? [] : [`${lo}-${hi}`];
  const k = splitPoint(n);
  if (m <= k) return [...consistencyIds(m, lo, lo + k, b), `${lo + k}-${hi}`];
  return [...consistencyIds(m - k, lo + k, hi, false), `${lo}-${lo + k}`];
}

const nodeLabel = (n: TreeNode, rootId: string) =>
  n.id === rootId ? 'root' : n.hi - n.lo === 1 ? `L${n.lo}` : `h${n.lo}..${n.hi - 1}`;

const X0 = 90, X1 = 1010, YL = 545, GAP = 125;

export default function Merkle() {
  const [size, setSize] = useState(5);
  const [mode, setMode] = useState<'inclusion' | 'consistency'>('inclusion');
  const [sel, setSel] = useState(2);
  const [m, setM] = useState(3);
  const [tampered, setTampered] = useState<number | null>(null);

  const base = useMemo(() => seedLog().slice(0, 8), []);
  const entries: Entry[] = useMemo(
    () => base.slice(0, size).map((e, i) => (i === tampered ? ({ ...e, version: '9.9.9' } as Entry) : e)),
    [base, size, tampered],
  );
  const honestLeaves = useMemo(() => base.slice(0, size).map(leafOf), [base, size]);
  const leaves = useMemo(() => entries.map(leafOf), [entries]);
  const tree = useMemo(() => buildTree(leaves), [leaves]);
  const honestRoot = useMemo(() => rootOf(honestLeaves), [honestLeaves]);
  const { placed, edges } = useMemo(() => layoutTree(tree, X0, X1, YL, GAP), [tree]);

  const selIdx = Math.min(sel, size - 1);
  const mm = Math.min(Math.max(m, 1), size - 1);

  // inclusion: proof served by the honest registry; leaf recomputed from what the client holds
  const inc = useMemo(() => {
    const proof = inclusionProof(selIdx, honestLeaves);
    const ok = verifyInclusion(leaves[selIdx], selIdx, size, proof, honestRoot);
    return { proof, ok, ids: proofNodeIds(tree, selIdx) };
  }, [selIdx, honestLeaves, leaves, size, honestRoot, tree]);

  // consistency: client pinned the honest root at size m; registry now shows `leaves`
  const con = useMemo(() => {
    if (size < 2) return null;
    const oldRoot = rootOf(honestLeaves.slice(0, mm));
    const proof = consistencyProof(mm, leaves);
    const ok = verifyConsistency(mm, size, oldRoot, tree.hash, proof);
    return { oldRoot, proof, ok, ids: consistencyIds(mm, 0, size, true) };
  }, [size, mm, honestLeaves, leaves, tree.hash]);

  const pathSet = new Set(mode === 'inclusion' ? inc.ids.path : []);
  const proofList = mode === 'inclusion' ? inc.ids.siblings : con?.ids ?? [];
  const proofSet = new Set(proofList);
  const changed = (id: string) => {
    if (tampered === null) return false;
    const [lo, hi] = id.split('-').map(Number);
    return tampered >= lo && tampered < hi;
  };

  const firstPromoted = edges.find((e) => e.promoted);

  return (
    <Slide>
      <Kicker n={6}>Merkle tree · RFC 6962</Kicker>
      <Title className="text-[56px]">One 32-byte root commits to the entire history.</Title>

      {/* controls */}
      <div className="absolute left-[120px] top-[268px] flex items-center gap-8">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[16px] uppercase tracking-[0.12em] text-mute mr-2">Entries</span>
          {[2, 3, 4, 5, 6, 7, 8].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => { setSize(n); if (tampered !== null && tampered >= n) setTampered(null); }}
              className={`w-10 h-10 rounded-lg border font-mono text-[18px] transition-colors ${size === n ? 'border-lime/70 text-lime bg-lime/8' : 'border-line-2 text-paper/75 hover:border-paper/40'}`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Btn active={mode === 'inclusion'} onClick={() => setMode('inclusion')}>Inclusion proof</Btn>
          <Btn active={mode === 'consistency'} onClick={() => setMode('consistency')}>Consistency proof</Btn>
        </div>
        <Btn tone={tampered === null ? 'threat' : 'default'} onClick={() => setTampered(tampered === null ? (mode === 'inclusion' ? selIdx : 0) : null)}>
          {tampered === null ? `Tamper with e${mode === 'inclusion' ? selIdx : 0}` : 'Restore entry'}
        </Btn>
      </div>

      {/* tree */}
      <div className="absolute left-[120px] top-[340px] w-[1100px] h-[660px]">
        <svg className="absolute inset-0" width={1100} height={660} aria-hidden>
          {edges.map((e, i) => {
            const onPath = pathSet.has(e.from.node.id) && pathSet.has(e.to.node.id);
            const bad = changed(e.from.node.id);
            return (
              <line
                key={`${e.from.node.id}>${e.to.node.id}`}
                x1={e.from.x} y1={e.from.y - 26} x2={e.to.x} y2={e.to.y + 26}
                stroke={bad ? '#F0625A' : onPath ? '#C8FF65' : 'rgba(242,240,233,0.22)'}
                strokeWidth={onPath || bad ? 2.2 : 1.4}
                strokeDasharray={e.promoted ? '6 6' : undefined}
                style={{ transition: 'stroke .3s' }}
                data-i={i}
              />
            );
          })}
          {firstPromoted && (
            <text
              x={(firstPromoted.from.x + firstPromoted.to.x) / 2 - 14}
              y={(firstPromoted.from.y + firstPromoted.to.y) / 2}
              textAnchor="end"
              fill="#F2C14E" fontSize={16} fontFamily="Geist Mono Variable, monospace"
            >
              promoted, not duplicated
            </text>
          )}
        </svg>

        {[...placed.values()].map((p) => {
          const id = p.node.id;
          const isLeaf = p.node.hi - p.node.lo === 1;
          const inProof = proofSet.has(id);
          const onPath = pathSet.has(id);
          const bad = changed(id);
          const inOld = mode === 'consistency' && p.node.hi <= mm;
          const cls = bad
            ? 'border-threat text-threat bg-threat/8'
            : inProof
              ? 'border-lime text-ink bg-lime'
              : onPath
                ? 'border-lime text-lime bg-ink'
                : inOld
                  ? 'border-paper/35 text-paper/80 bg-paper/8'
                  : 'border-line-2 text-paper/70 bg-ink-2';
          return (
            <motion.button
              key={id}
              type="button"
              layout
              transition={{ duration: 0.45, ease }}
              onClick={() => isLeaf && setSel(p.node.lo)}
              disabled={!isLeaf}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[124px] h-[52px] rounded-lg border flex flex-col items-center justify-center transition-colors duration-300 ${cls} ${isLeaf ? 'cursor-pointer hover:border-lime/70' : 'cursor-default'}`}
              style={{ left: p.x, top: p.y }}
            >
              <span className="font-mono text-[14px] leading-none opacity-80">{nodeLabel(p.node, tree.id)}</span>
              <span className="font-mono text-[17px] leading-tight">{p.node.hash.slice(0, 8)}</span>
            </motion.button>
          );
        })}

        {entries.map((e, i) => {
          const p = placed.get(`${i}-${i + 1}`)!;
          return (
            <motion.button
              key={i}
              type="button"
              layout
              onClick={() => setSel(i)}
              className={`absolute -translate-x-1/2 text-center w-[130px] transition-colors ${mode === 'inclusion' && selIdx === i ? 'text-lime' : 'text-mute hover:text-paper'}`}
              style={{ left: p.x, top: YL + 40 }}
            >
              <div className="font-mono text-[16px]">e{i}</div>
              <div className="text-[15px] leading-tight">{e.project}</div>
              <div className={`font-mono text-[15px] ${tampered === i ? 'text-threat' : ''}`}>{e.version}</div>
            </motion.button>
          );
        })}

        <div className="absolute left-0 top-[6px] font-mono text-[17px] text-mute space-y-1">
          <div><span className="text-paper/85">LH(e)</span> = SHA-256(<span className="text-amber">0x00</span> ‖ canonical entry)</div>
          <div><span className="text-paper/85">NH(l, r)</span> = SHA-256(<span className="text-amber">0x01</span> ‖ l ‖ r)</div>
        </div>
        <div className="absolute left-0 top-[70px]"><Illustrative /></div>
      </div>

      {/* explanation panel */}
      <div className="absolute left-[1260px] right-[120px] top-[350px] h-[640px] border-l border-line pl-10">
        <AnimatePresence mode="wait">
          {mode === 'inclusion' ? (
            <motion.div key="inc" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Inclusion proof · e{selIdx}</div>
              <p className="text-[21px] leading-snug text-paper/85 mt-3">
                Click any leaf. The client needs only the <span className="text-lime">{inc.proof.length} highlighted sibling hash{inc.proof.length === 1 ? '' : 'es'}</span> — about log₂ n — to rebuild the root.
              </p>
              <div className="mt-5 space-y-2 font-mono text-[17px]">
                <Row k="leaf" v={`LH(e${selIdx})`} h={leaves[selIdx]} bad={tampered === selIdx} />
                {inc.ids.siblings.slice().reverse().map((sid, i) => (
                  <Row key={sid} k={`sibling ${i + 1}`} v={nodeLabel(placed.get(sid)!.node, tree.id)} h={inc.proof[i]} lime />
                ))}
              </div>
              <Verdict
                ok={inc.ok}
                okText="Recomputed root = signed root"
                badText="Recomputed root ≠ signed root"
                code="NOT_IN_LOG"
                note={tampered !== null && !inc.ok ? 'One changed entry changes every hash on its path, and the root.' : undefined}
              />
              <div className="mt-4 font-mono text-[16px] text-mute">signed root <span className="text-paper/80">{honestRoot.slice(0, 24)}…</span></div>
              {tampered !== null && <div className="font-mono text-[16px] text-mute">current root <span className="text-threat">{tree.hash.slice(0, 24)}…</span></div>}
            </motion.div>
          ) : (
            <motion.div key="con" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Consistency proof · {mm} → {size}</div>
              <p className="text-[21px] leading-snug text-paper/85 mt-3">
                The client pinned the root of the first <span className="text-paper">{mm}</span> entries. The proof shows those entries are still the prefix of today’s tree — it only grew.
              </p>
              <div className="mt-4 flex items-center gap-3">
                <span className="font-mono text-[16px] text-mute">pinned size</span>
                <input
                  type="range" min={1} max={size - 1} value={mm}
                  onChange={(e) => setM(parseInt(e.target.value, 10))}
                  onPointerUp={(e) => e.currentTarget.blur()}
                  className="flex-1 accent-[#C8FF65]"
                  aria-label="Pinned size"
                />
                <span className="font-mono text-[20px] w-6 text-right">{mm}</span>
              </div>
              <div className="mt-4 space-y-2 font-mono text-[17px]">
                <Row k="pinned root" v={`size ${mm}`} h={con!.oldRoot} />
                {con!.ids.map((sid, i) => (
                  <Row key={sid} k={`proof ${i + 1}`} v={nodeLabel(placed.get(sid)!.node, tree.id)} h={con!.proof[i]} lime />
                ))}
              </div>
              <Verdict
                ok={con!.ok}
                okText="Pinned history is a prefix of the current log"
                badText="No proof bridges the pinned root"
                code="LOG_REWRITTEN"
                note={!con!.ok ? 'An old entry was rewritten, so the pinned root cannot be reached.' : tampered !== null ? 'The tampered entry is outside the pinned prefix.' : undefined}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Slide>
  );
}

function Row({ k, v, h, lime, bad }: { k: string; v: string; h: string; lime?: boolean; bad?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[120px] text-mute shrink-0">{k}</span>
      <span className={`w-[96px] shrink-0 ${lime ? 'text-lime' : 'text-paper/80'}`}>{v}</span>
      <span className={bad ? 'text-threat' : 'text-paper/60'}>{h.slice(0, 16)}…</span>
    </div>
  );
}

function Verdict({ ok, okText, badText, code, note }: { ok: boolean; okText: string; badText: string; code: string; note?: string }) {
  return (
    <div className="mt-6 pt-5 border-t border-line">
      <div className={`flex items-center gap-3 text-[24px] font-[540] ${ok ? 'text-lime' : 'text-threat'}`}>
        {ok ? <Check size={26} /> : <X size={26} />} {ok ? okText : badText}
      </div>
      {!ok && <div className="mt-3"><CodeChip code={code} /></div>}
      {note && <div className="mt-3 text-[18px] text-mute leading-snug">{note}</div>}
    </div>
  );
}
