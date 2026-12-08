import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import logo from '../assets/ensia-light.png';
import { Reveal, ease } from '../components/ui';
import { layoutTree } from '../components/treeLayout';
import { buildTree, proofNodeIds } from '../lib/merkle';
import { leafOf, seedLog } from '../lib/registry';

export default function Opening() {
  const { placed, edges, root, tree } = useMemo(() => {
    const leaves = seedLog().map(leafOf);
    const tree = buildTree(leaves);
    const { placed, edges } = layoutTree(tree, 1060, 1800, 470, 94);
    return { placed, edges, root: tree.hash, tree };
  }, []);

  // a single proof path travels leaf → root, cycling through the log
  const [leaf, setLeaf] = useState(11);
  useEffect(() => {
    const t = window.setInterval(() => setLeaf((l) => (l + 5) % 16), 2600);
    return () => window.clearInterval(t);
  }, []);
  const path = useMemo(() => new Set(proofNodeIds(tree, leaf).path), [tree, leaf]);
  const rootP = placed.get(tree.id)!;

  return (
    <div className="absolute inset-0 grid-bg">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_30%,rgba(200,255,101,0.06),transparent_55%)]" />

      <svg className="absolute inset-0" width={1920} height={1080} aria-hidden>
        {edges.map((e, i) => {
          const on = path.has(e.from.node.id) && path.has(e.to.node.id);
          return (
            <motion.line
              key={i}
              x1={e.from.x} y1={e.from.y} x2={e.to.x} y2={e.to.y}
              stroke={on ? '#C8FF65' : 'rgba(242,240,233,0.22)'}
              strokeWidth={on ? 2 : 1.2}
              strokeDasharray={e.promoted ? '5 6' : undefined}
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.25 + e.from.node.height * 0.28, ease }}
            />
          );
        })}
        {[...placed.values()].map((p) => {
          const isLeaf = p.node.height === 0;
          const on = path.has(p.node.id);
          return (
            <motion.rect
              key={p.node.id}
              x={p.x - (isLeaf ? 7 : 5)} y={p.y - (isLeaf ? 7 : 5)}
              width={isLeaf ? 14 : 10} height={isLeaf ? 14 : 10} rx={isLeaf ? 2 : 5}
              fill={on ? '#C8FF65' : isLeaf ? '#1d1f24' : '#101114'}
              stroke={on ? '#C8FF65' : 'rgba(242,240,233,0.45)'}
              strokeWidth={1.2}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, delay: 0.15 + p.node.height * 0.28 }}
              style={{ transformOrigin: `${p.x}px ${p.y}px`, transition: 'fill .35s, stroke .35s' }}
            />
          );
        })}
        <motion.circle
          cx={rootP.x} cy={rootP.y} r={22} fill="none" stroke="#C8FF65" strokeOpacity={0.5}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0.25], r: [10, 26, 22] }}
          transition={{ duration: 1.6, delay: 1.5 }}
        />
      </svg>

      <Reveal delay={1.3} className="absolute font-mono text-[17px] text-mute" y={6}>
        <div style={{ position: 'absolute', left: rootP.x + 40, top: rootP.y - 26, whiteSpace: 'nowrap' }}>
          <div className="text-lime">signed tree head</div>
          <div>root {root.slice(0, 16)}…</div>
          <div>size 16</div>
        </div>
      </Reveal>
      <Reveal delay={1.1} className="absolute left-[1060px] top-[500px] font-mono text-[15px] text-dim w-[740px] flex justify-between">
        <span>e0</span>
        <span>16 signed release entries · append-only</span>
        <span>e15</span>
      </Reveal>

      <div className="absolute left-[120px] top-[92px] flex items-center gap-6">
        <img src={logo} alt="ENSIA" className="h-[34px] w-auto opacity-90" />
        <span className="w-px h-7 bg-line-2" />
        <span className="font-mono text-[18px] tracking-[0.16em] uppercase text-mute">Software Registry Project · November 2026</span>
      </div>

      <div className="absolute left-[120px] top-[590px] right-[120px]">
        <motion.h1
          className="text-[136px] leading-[0.94] font-[600] tracking-[-0.05em]"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease, delay: 0.1 }}
        >
          Software Release
          <br />
          <span className="text-paper/55">Integrity Registry</span>
        </motion.h1>
      </div>

      <Reveal delay={0.7} className="absolute left-[124px] top-[864px] text-[30px] leading-snug text-paper/80">
        A registry that may lie — and a client that can <span className="text-lime">detect</span> when it does.
      </Reveal>
      <Reveal delay={0.9} className="absolute right-[120px] top-[872px] font-mono text-[19px] text-mute">
        Kaizra Yacine · Souhaib Djenane · Taleb Wassim
      </Reveal>
    </div>
  );
}
