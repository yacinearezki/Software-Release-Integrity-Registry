import { AnimatePresence, motion } from 'motion/react';
import { Check, FileArchive, FileText, Server, Laptop, Skull } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Btn, Hex, Kicker, Reveal, Slide, Title, ease } from '../components/ui';
import { sha256Hex, toBytes } from '../lib/crypto';
import { releaseFile } from '../lib/registry';

const STEPS = ['Honest server', 'Attacker gets in', 'Replaces both', 'User verifies'];

export default function Problem() {
  const [step, setStep] = useState(0);
  const genuine = useMemo(() => sha256Hex(releaseFile('sentinel-agent', '1.1.0')), []);
  const evil = useMemo(() => sha256Hex(toBytes('sentinel-agent v1.1.0\nbackdoored build\n')), []);
  const swapped = step >= 2;
  const hacked = step >= 1;
  const fileHash = swapped ? evil : genuine;

  return (
    <Slide>
      <Kicker n={2}>The problem</Kicker>
      <Title>
        A checksum beside the download is only
        <br />
        as honest as the server that hosts both.
      </Title>

      <div className="absolute left-[120px] right-[120px] top-[372px] h-[520px]">
        {/* server */}
        <motion.div
          className="absolute left-0 top-0 w-[820px] h-[470px] rounded-2xl border bg-ink-2"
          animate={{ borderColor: hacked ? 'rgba(240,98,90,0.55)' : 'rgba(242,240,233,0.14)' }}
          transition={{ duration: 0.5 }}
        >
          <div className="flex items-center justify-between px-8 h-[72px] border-b border-line">
            <div className="flex items-center gap-3 text-[22px]">
              <Server size={24} className={hacked ? 'text-threat' : 'text-mute'} />
              <span className="font-mono">downloads.project.example</span>
            </div>
            <AnimatePresence>
              {hacked && (
                <motion.div
                  className="flex items-center gap-2 font-mono text-[18px] text-threat"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                >
                  <Skull size={20} /> attacker has the host
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="px-8 pt-8 space-y-6">
            <Row
              icon={<FileArchive size={26} />}
              name="sentinel-agent-1.1.0.tar.gz"
              tone={swapped ? 'threat' : 'normal'}
              sub={swapped ? 'backdoored build' : 'the maintainer’s build'}
              k={swapped ? 'evil-f' : 'good-f'}
            />
            <Row
              icon={<FileText size={26} />}
              name="SHA256SUMS"
              tone={swapped ? 'threat' : 'normal'}
              sub={<Hex value={fileHash} className="text-[19px] leading-relaxed" group={8} wrap={32} />}
              k={swapped ? 'evil-h' : 'good-h'}
            />
          </div>
          <div className="absolute bottom-6 left-8 right-8 text-[19px] text-mute">
            Same machine, same credentials, same point of compromise.
          </div>
        </motion.div>

        {/* download arrow */}
        <svg className="absolute left-[820px] top-[200px]" width={240} height={60} aria-hidden>
          <line x1={10} y1={30} x2={226} y2={30} stroke="rgba(242,240,233,0.3)" strokeWidth={1.5} strokeDasharray="4 6" />
          <path d="M218 22 L230 30 L218 38" fill="none" stroke="rgba(242,240,233,0.5)" strokeWidth={1.5} />
          <circle r={5} fill={swapped ? '#F0625A' : '#C8FF65'}>
            <animateMotion dur="1.6s" repeatCount="indefinite" path="M10 30 L222 30" />
          </circle>
          <text x={118} y={14} textAnchor="middle" fill="#888D98" fontSize={16} fontFamily="Geist Mono Variable, monospace">download</text>
        </svg>

        {/* user */}
        <div className="absolute left-[1060px] top-0 w-[620px] h-[470px] rounded-2xl border border-line-2 bg-ink-2">
          <div className="flex items-center gap-3 px-8 h-[72px] border-b border-line text-[22px]">
            <Laptop size={24} className="text-mute" /> User’s machine
          </div>
          <div className="px-8 pt-7 font-mono text-[18px] text-mute space-y-1">
            <div className="text-paper/80">$ sha256sum sentinel-agent-1.1.0.tar.gz</div>
            <AnimatePresence mode="wait">
              {step >= 3 || step === 0 ? (
                <motion.div key={fileHash} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Hex value={fileHash} className="text-[19px] text-paper/70 leading-relaxed" group={8} wrap={32} />
                </motion.div>
              ) : (
                <motion.div key="wait" className="text-dim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  waiting for the next download…
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="px-8 mt-8">
            <AnimatePresence mode="wait">
              {(step === 1 || step === 2) && (
                <motion.div key="mid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
                  <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">The user’s only reference</div>
                  <div className="mt-3 text-[26px] leading-snug text-paper/85">
                    SHA256SUMS — fetched from <span className="font-mono text-threat text-[22px]">downloads.project.example</span>, the same host the attacker now controls.
                  </div>
                </motion.div>
              )}
              {(step === 0 || step === 3) && (
                <motion.div
                  key={step}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.45, ease }}
                >
                  <div className="flex items-center gap-3 text-[34px] font-[560] text-lime">
                    <Check size={34} strokeWidth={2.5} /> Checksum matches
                  </div>
                  {step === 3 ? (
                    <div className="mt-4 text-[30px] leading-tight font-[560] text-threat">
                      The check passes.
                      <br />
                      The file is malicious.
                    </div>
                  ) : (
                    <div className="mt-4 text-[22px] text-mute">Published hash = computed hash.</div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* stepper */}
        <div className="absolute left-0 top-[500px] flex items-center gap-3">
          {STEPS.map((s, i) => (
            <Btn key={s} onClick={() => setStep(i)} active={step === i}>
              <span className="font-mono text-[16px] opacity-70">{i + 1}</span> {s}
            </Btn>
          ))}
        </div>
        <Reveal delay={0.3} className="absolute right-0 top-[506px] text-[22px] text-mute max-w-[620px] text-right">
          A matching checksum proves the bytes match <span className="text-paper">the server’s claim</span> — not the maintainer’s.
        </Reveal>
      </div>
    </Slide>
  );
}

function Row({ icon, name, sub, tone, k }: { icon: React.ReactNode; name: string; sub: React.ReactNode; tone: 'normal' | 'threat'; k: string }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={k}
        className={`flex gap-5 rounded-xl border px-6 py-5 ${tone === 'threat' ? 'border-threat/45 bg-threat/6' : 'border-line bg-ink'}`}
        initial={{ opacity: 0, rotateX: -60 }}
        animate={{ opacity: 1, rotateX: 0 }}
        exit={{ opacity: 0, rotateX: 60 }}
        transition={{ duration: 0.4, ease }}
      >
        <div className={tone === 'threat' ? 'text-threat mt-1' : 'text-mute mt-1'}>{icon}</div>
        <div className="min-w-0">
          <div className={`font-mono text-[24px] ${tone === 'threat' ? 'text-threat' : 'text-paper'}`}>{name}</div>
          <div className={`mt-1 text-[18px] ${tone === 'threat' ? 'text-threat/80' : 'text-mute'}`}>{sub}</div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
