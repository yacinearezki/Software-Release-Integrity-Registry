import { AnimatePresence, motion } from 'motion/react';
import { BookLock, HardDrive, ShieldCheck, UserPen } from 'lucide-react';
import { useState } from 'react';
import { Btn, Kicker, Slide, Title, ease } from '../components/ui';

const PHASES = ['Independent registry', 'The registry can lie', 'Make the lie detectable'];

type P = { x: number; y: number };
const M: P = { x: 250, y: 300 };
const R: P = { x: 840, y: 150 };
const D: P = { x: 840, y: 470 };
const V: P = { x: 1430, y: 300 };

export default function Idea() {
  const [phase, setPhase] = useState(0);
  const lying = phase === 1;
  const proven = phase === 2;

  const edge = (a: P, b: P, label: string, tone: string, dashed = false, lx = 0, ly = -14) => (
    <g>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={tone} strokeWidth={1.6} strokeDasharray={dashed ? '5 7' : undefined} />
      <circle r={5} fill={tone}>
        <animateMotion dur="2.4s" repeatCount="indefinite" path={`M${a.x} ${a.y} L${b.x} ${b.y}`} />
      </circle>
      <text x={(a.x + b.x) / 2 + lx} y={(a.y + b.y) / 2 + ly} textAnchor="middle" fill="#888D98" fontSize={18} fontFamily="Geist Mono Variable, monospace">
        {label}
      </text>
    </g>
  );

  return (
    <Slide>
      <Kicker n={3}>The core idea</Kicker>
      <Title>
        Keep the record away from the download.
        <br />
        <span className="text-paper/55">Then assume the record can lie, too.</span>
      </Title>

      <div className="absolute left-[120px] top-[360px] w-[1680px] h-[600px]">
        <svg className="absolute inset-0" width={1680} height={600} aria-hidden>
          {edge(M, R, 'signed release record', '#C8FF65', false, -120, -34)}
          {edge(M, D, 'release file', 'rgba(242,240,233,0.45)', true, -110, 40)}
          {edge(D, V, 'file bytes · untrusted', 'rgba(242,240,233,0.45)', true, -40, -40)}
          {edge(R, V, proven ? 'entry + proofs + signed tree head' : 'signed entry', lying ? '#F0625A' : '#C8FF65', false, 130, -34)}
        </svg>

        <Node p={M} icon={<UserPen size={26} />} title="Maintainer" sub="hashes & signs in the browser" />
        <Node p={D} icon={<HardDrive size={26} />} title="Download mirror" sub="hosts files and nothing else" />
        <Node
          p={R}
          icon={<BookLock size={26} />}
          title="Registry"
          sub={lying ? 'hacked · rolled back · split views' : 'append-only log of signed releases'}
          tone={lying ? 'threat' : 'lime'}
        />
        <Node
          p={V}
          icon={<ShieldCheck size={26} />}
          title="Verifier"
          sub={proven ? 'pins the last tree head it accepted' : 'checks the file against the record'}
          tone={proven ? 'lime' : 'default'}
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={phase}
            className="absolute left-0 top-[440px] w-[560px]"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease }}
          >
            {phase === 0 && (
              <p className="text-[26px] leading-snug text-paper/85">
                Maintainers sign release records. A separate registry keeps them. The mirror can no longer forge the reference.
              </p>
            )}
            {phase === 1 && (
              <p className="text-[26px] leading-snug text-paper/85">
                But the registry is <span className="text-threat">just another server</span>. It can hide a revocation, drop history, or show
                different lists to different users — without breaking a single signature.
              </p>
            )}
            {phase === 2 && (
              <p className="text-[26px] leading-snug text-paper/85">
                Design premise: <span className="text-lime">the registry may lie; the lie must be detectable.</span> Every answer carries proofs
                the client recomputes, and the client remembers what it saw.
              </p>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="absolute right-0 top-[478px] w-[620px]">
          <AnimatePresence>
            {proven && (
              <motion.div className="space-y-1.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {[
                  ['Append-only', 'entries are added; nothing changes silently'],
                  ['Publicly verifiable', 'proofs recomputed by the client'],
                  ['Tamper-evident', 'not tamper-proof: lies leave evidence'],
                ].map(([a, b], i) => (
                  <motion.div
                    key={a}
                    className="flex items-baseline gap-4 border-t border-line pt-2 pb-1"
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 + i * 0.12, ease }}
                  >
                    <span className="text-[22px] font-[560] text-lime w-[220px] shrink-0">{a}</span>
                    <span className="text-[18px] text-mute">{b}</span>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="absolute left-[120px] top-[322px] flex gap-3">
        {PHASES.map((p, i) => (
          <Btn key={p} onClick={() => setPhase(i)} active={phase === i}>
            <span className="font-mono text-[16px] opacity-70">{i + 1}</span> {p}
          </Btn>
        ))}
      </div>
    </Slide>
  );
}

function Node({ p, icon, title, sub, tone = 'default' }: { p: P; icon: React.ReactNode; title: string; sub: string; tone?: 'default' | 'lime' | 'threat' }) {
  const border = tone === 'lime' ? 'rgba(200,255,101,0.55)' : tone === 'threat' ? 'rgba(240,98,90,0.6)' : 'rgba(242,240,233,0.16)';
  const ic = tone === 'lime' ? 'text-lime' : tone === 'threat' ? 'text-threat' : 'text-mute';
  return (
    <motion.div
      className="absolute -translate-x-1/2 -translate-y-1/2 w-[340px] h-[116px] rounded-2xl border bg-ink-2 px-6 py-5"
      style={{ left: p.x, top: p.y }}
      animate={{ borderColor: border }}
      transition={{ duration: 0.4 }}
    >
      <div className="flex items-center gap-3">
        <span className={ic}>{icon}</span>
        <span className="text-[26px] font-[560] tracking-tight">{title}</span>
      </div>
      <div className="mt-1.5 text-[18px] text-mute leading-snug">{sub}</div>
    </motion.div>
  );
}
