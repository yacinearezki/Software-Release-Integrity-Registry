import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Btn, Kicker, Slide, Tag, Title, ease } from '../components/ui';

const ROWS: [string, string, string][] = [
  ['Who holds the history', 'One registry operator', 'A consortium of validators — e.g. labs, clubs, university IT'],
  ['Who can append', 'The registry, only with a valid maintainer signature', 'Any member, once consensus accepts it; a contract checks the signature'],
  ['How a lie is handled', 'Detected afterwards: pinned head + consistency proof', 'Refused up front, as long as enough validators are honest'],
  ['First use · split view', 'Trust on first use; gossip not implemented', 'Narrowed if clients query several independent nodes'],
  ['Stolen maintainer key', 'Not prevented', 'Not prevented either — the chain records what keys sign'],
  ['Availability', 'A single server', 'Replicated across nodes'],
  ['Cost & complexity', 'One Node server, JSON files, two proofs', 'Node operation, consensus latency, contract upgrades'],
  ['Governance', 'One operator decides', 'Who admits validators and maintainers?'],
];

const FNS = [
  ['registerMaintainer(pubKey)', 'bind an Ed25519 key to an account'],
  ['publishRelease(project, version, fileHash, sig)', 'verify sig, reject duplicates, store record'],
  ['revokeRelease(targetId, reason, sig)', 'author or admin only; append, never delete'],
  ['getRelease(project, version)', 'read-only lookup'],
  ['isRevoked(targetId)', 'read-only revocation check'],
];

export default function Blockchain() {
  const [view, setView] = useState<'compare' | 'design'>('compare');
  return (
    <Slide>
      <div className="flex items-center gap-5">
        <Kicker n={12}>Blockchain · a comparison</Kicker>
        <Tag tone="amber">proposed alternative · not implemented</Tag>
      </div>
      <Title className="text-[54px]">
        A blockchain would spread trust across operators.
        <br />
        <span className="text-paper/45">It would not remove the need to verify.</span>
      </Title>

      <div className="absolute left-[120px] right-[120px] top-[318px] flex items-center justify-between">
        <p className="text-[21px] text-mute max-w-[1080px] leading-snug">
          Why it is relevant: both designs answer the same question — how can many parties share one history that no single party can rewrite silently?
        </p>
        <div className="flex gap-2">
          <Btn active={view === 'compare'} onClick={() => setView('compare')}>Comparison</Btn>
          <Btn active={view === 'design'} onClick={() => setView('design')}>Proposed design</Btn>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {view === 'compare' ? (
          <motion.div
            key="c"
            className="absolute left-[120px] right-[120px] top-[412px]"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}
          >
            <div className="grid grid-cols-[330px_1fr_1fr] gap-x-10 pb-3 border-b border-line-2">
              <span />
              <span className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Built · transparency log</span>
              <span className="font-mono text-[16px] uppercase tracking-[0.14em] text-amber">Proposed · permissioned chain</span>
            </div>
            {ROWS.map(([k, a, b], i) => (
              <motion.div
                key={k}
                className="grid grid-cols-[330px_1fr_1fr] gap-x-10 py-[11px] border-b border-line"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 * i }}
              >
                <span className="text-[20px] text-mute">{k}</span>
                <span className="text-[20px] text-paper/90">{a}</span>
                <span className="text-[20px] text-paper/70">{b}</span>
              </motion.div>
            ))}
          </motion.div>
        ) : (
          <motion.div
            key="d"
            className="absolute left-[120px] right-[120px] top-[412px] grid grid-cols-[1fr_1fr_1fr] gap-10"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}
          >
            <div>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-amber">Platform & consensus</div>
              <p className="text-[22px] leading-snug mt-3 text-paper/90">A permissioned EVM network such as Hyperledger Besu, run by a known set of institutions.</p>
              <p className="text-[22px] leading-snug mt-3 text-paper/90">QBFT consensus: blocks are final once a supermajority signs; tolerates <span className="font-mono">f</span> faulty of <span className="font-mono">3f + 1</span> validators. No mining, no token.</p>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-amber mt-8">On-chain vs. off-chain</div>
              <div className="mt-3 space-y-2 text-[19px]">
                <div><span className="text-paper">On-chain:</span> <span className="text-mute">maintainer keys, release records (hashes + signatures), revocations</span></div>
                <div><span className="text-paper">Off-chain:</span> <span className="text-mute">the release files themselves on mirrors, large metadata, docs</span></div>
              </div>
            </div>
            <div>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-amber">Smart-contract functions</div>
              <div className="mt-3 space-y-3">
                {FNS.map(([f, d]) => (
                  <div key={f} className="rounded-lg border border-line px-4 py-2.5">
                    <div className="font-mono text-[17px] text-paper/90">{f}</div>
                    <div className="text-[16px] text-mute">{d}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-amber">A lighter middle path</div>
              <p className="text-[22px] leading-snug mt-3 text-paper/90">
                Keep the transparency log, and periodically anchor its signed tree head on a public chain.
              </p>
              <p className="text-[20px] leading-snug mt-3 text-mute">
                The anchor acts as a pin every client can share — the role gossip plays in our limitations — at the cost of a chain dependency.
              </p>
              <div className="mt-8 rounded-xl border border-line-2 px-5 py-4 text-[20px] leading-snug text-paper/85">
                Why we built a log: one operator, cheap appends, and lies still become <span className="text-lime">detectable</span> — without running a consortium.
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Slide>
  );
}
