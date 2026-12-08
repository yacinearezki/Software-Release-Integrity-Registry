import { motion } from 'motion/react';
import { Check, Minus } from 'lucide-react';
import { Kicker, Reveal, Slide, Title, ease } from '../components/ui';

const STATS = [
  { v: '8 / 8', l: 'scenarios end at their stage, each with a distinct code' },
  { v: '56', l: 'unit tests' },
  { v: '12', l: 'end-to-end checks: signup, key registration, publish, revocation, verdicts' },
  { v: '528', l: 'inclusion-proof cases: every leaf of every tree size 1 – 32' },
  { v: 'all', l: 'admissible consistency-proof size pairs up to 32' },
  { v: 'RFC 8032', l: 'published Ed25519 test vectors — not checked against itself' },
];

const YES = [
  'Inclusion and consistency verifiers accept every honest proof up to size 32',
  'Altering any single proof node is always rejected',
  'Leaf hashes substituted into audit paths are rejected (0x00 / 0x01 separation)',
  'Each documented attack is stopped, at the documented stage, with its own code',
];
const NO = [
  'Performance or scalability — no benchmarks were reported',
  'A formal proof — the security argument is informal',
  'Protection against a stolen maintainer key or a first-use attack',
  'Behaviour under real deployment: multiple operators, real users, outages',
];

const CELL = 9, PITCH = 11;

export default function Evaluation() {
  const cells: { n: number; i: number }[] = [];
  for (let n = 1; n <= 32; n++) for (let i = 0; i < n; i++) cells.push({ n, i });

  return (
    <Slide>
      <Kicker n={10}>Evaluation</Kicker>
      <Title className="text-[56px]">What the evidence establishes — and what it does not.</Title>

      <div className="absolute left-[120px] top-[290px] w-[880px] grid grid-cols-3 gap-x-10 gap-y-8">
        {STATS.map((s, k) => (
          <Reveal key={s.l} delay={0.08 * k}>
            <div className={`text-[56px] font-[600] tracking-[-0.04em] leading-none tnum ${k === 0 ? 'text-lime' : 'text-paper'}`}>{s.v}</div>
            <div className="text-[18px] text-mute leading-snug mt-3">{s.l}</div>
          </Reveal>
        ))}
      </div>

      {/* 528-case triangle */}
      <div className="absolute left-[1090px] top-[290px]">
        <svg width={32 * PITCH + 30} height={32 * PITCH + 30} aria-label="528 inclusion-proof cases">
          {cells.map(({ n, i }) => (
            <motion.rect
              key={`${n}-${i}`}
              x={24 + i * PITCH} y={(n - 1) * PITCH} width={CELL} height={CELL} rx={1.5}
              fill="#C8FF65"
              initial={{ opacity: 0.06 }}
              animate={{ opacity: 0.85 }}
              transition={{ delay: 0.3 + n * 0.035, duration: 0.3 }}
            />
          ))}
          <text x={0} y={8} fill="#888D98" fontSize={15} fontFamily="Geist Mono Variable, monospace">n=1</text>
          <text x={0} y={31 * PITCH + 8} fill="#888D98" fontSize={15} fontFamily="Geist Mono Variable, monospace">32</text>
          <text x={24} y={32 * PITCH + 20} fill="#888D98" fontSize={15} fontFamily="Geist Mono Variable, monospace">leaf index i →</text>
        </svg>
      </div>
      <Reveal delay={0.6} className="absolute left-[1500px] top-[300px] w-[300px]">
        <div className="text-[22px] leading-snug text-paper/90">Exhaustive, not sampled.</div>
        <p className="text-[18px] text-mute leading-snug mt-3">
          Each square is one (tree size, leaf) pair: an inclusion proof generated, verified, then attacked node by node.
        </p>
        <p className="text-[18px] text-mute leading-snug mt-3">Verifiers written from the RFC 6962 text.</p>
      </Reveal>

      <div className="absolute left-[120px] right-[120px] top-[700px] grid grid-cols-2 gap-16 border-t border-line pt-7">
        <div>
          <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Establishes</div>
          <ul className="mt-4 space-y-2.5">
            {YES.map((t, i) => (
              <motion.li key={t} className="flex gap-3 text-[21px] leading-snug" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.08, ease }}>
                <Check size={22} className="text-lime shrink-0 mt-0.5" /> {t}
              </motion.li>
            ))}
          </ul>
        </div>
        <div>
          <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Does not establish</div>
          <ul className="mt-4 space-y-2.5">
            {NO.map((t, i) => (
              <motion.li key={t} className="flex gap-3 text-[21px] leading-snug text-paper/75" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.6 + i * 0.08, ease }}>
                <Minus size={22} className="text-mute shrink-0 mt-0.5" /> {t}
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </Slide>
  );
}
