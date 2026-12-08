import { AnimatePresence, motion } from 'motion/react';
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PipelineRail } from '../components/PipelineRail';
import { Btn, CodeChip, Illustrative, Kicker, Slide, Title, ease } from '../components/ui';
import { STAGES, honestRun } from '../lib/registry';

const MEANING: Record<number, { codes: string[]; fails: string }> = {
  1: { codes: ['NO_MATCH'], fails: 'These bytes correspond to no release the registry has recorded.' },
  2: { codes: ['BAD_SIGNATURE'], fails: 'The entry is not what its maintainer signed.' },
  3: { codes: ['REVOKED'], fails: 'The release was withdrawn; the recorded reason is shown.' },
  4: { codes: ['NOT_IN_LOG'], fails: 'The registry cannot prove the entry is in the log it committed to.' },
  5: { codes: ['BAD_STH'], fails: 'The tree head does not come from the pinned server key.' },
  6: { codes: [], fails: 'Never fails. With no pin, the current head becomes the pin — trust on first use.' },
  7: { codes: ['LOG_SHRANK', 'SPLIT_VIEW', 'LOG_REWRITTEN'], fails: 'History disappeared · two histories at one size · the pinned history was rewritten.' },
};

export default function Pipeline() {
  const { result, view } = useMemo(() => honestRun(), []);
  const [revealed, setRevealed] = useState(0);
  const [sel, setSel] = useState(1);
  const [auto, setAuto] = useState(false);

  useEffect(() => {
    if (!auto) return;
    if (revealed >= 7) { setAuto(false); return; }
    const t = window.setTimeout(() => { setRevealed((r) => r + 1); setSel(Math.min(revealed + 1, 7)); }, 650);
    return () => window.clearTimeout(t);
  }, [auto, revealed]);

  const next = () => { const r = Math.min(revealed + 1, 7); setRevealed(r); setSel(r); };
  const reset = () => { setRevealed(0); setSel(1); setAuto(false); };
  const st = STAGES[sel - 1];
  const res = result.stages[sel - 1];
  const done = revealed >= 7;

  return (
    <Slide>
      <Kicker n={8}>Seven-stage verification</Kicker>
      <Title className="text-[56px]">The client re-derives every claim itself.</Title>

      <div className="absolute left-[120px] right-[120px] top-[275px] flex items-center justify-between">
        <div className="font-mono text-[17px] text-mute">
          returning client · pinned size <span className="text-paper">16</span> · registry honestly grew to <span className="text-paper">17</span> · file sentinel-agent 1.0.1
        </div>
        <div className="flex gap-2">
          <Btn tone="primary" onClick={next} disabled={done}><SkipForward size={19} /> Run stage {Math.min(revealed + 1, 7)}</Btn>
          <Btn onClick={() => (done ? (reset(), setAuto(true)) : setAuto((a) => !a))}>{auto ? <Pause size={19} /> : <Play size={19} />} {auto ? 'Pause' : 'Run all'}</Btn>
          <Btn onClick={reset}><RotateCcw size={18} /> Reset</Btn>
        </div>
      </div>

      <div className="absolute left-[120px] top-[360px]">
        <PipelineRail results={result.stages} revealed={revealed} width={1680} selected={sel} onSelect={setSel} />
      </div>

      <div className="absolute left-[120px] right-[120px] top-[640px] h-[230px] border-t border-line pt-7 grid grid-cols-[1fr_1fr_520px] gap-12">
        <AnimatePresence mode="wait">
          <motion.div key={sel} className="contents" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease }}>
            <div>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Stage {st.n} · {st.group}</div>
              <div className="text-[36px] font-[580] tracking-tight mt-2">{st.name}</div>
              <p className="text-[22px] text-paper/85 leading-snug mt-3">{st.check}</p>
            </div>
            <div>
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">If it fails</div>
              <div className="flex flex-wrap gap-2 mt-3">
                {MEANING[sel].codes.length ? MEANING[sel].codes.map((c) => <CodeChip key={c} code={c} />) : <CodeChip code="first use → pin stored" tone="mute" />}
              </div>
              <p className="text-[21px] text-paper/80 leading-snug mt-4">{MEANING[sel].fails}</p>
            </div>
            <div className="rounded-2xl border border-line-2 bg-ink-2 px-7 py-6 self-start">
              <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Live output</div>
              {sel <= revealed ? (
                <div className="font-mono text-[19px] text-lime mt-3 leading-snug">✓ {res.detail}</div>
              ) : (
                <div className="font-mono text-[19px] text-dim mt-3">not yet run</div>
              )}
              <div className="mt-5"><Illustrative>Computed live · illustrative log</Illustrative></div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* client memory vs the registry's present */}
      <div className="absolute left-[120px] right-[120px] top-[880px] h-[100px] rounded-2xl border border-line-2 bg-ink-2 grid grid-cols-[1fr_360px_1fr] items-center px-8">
        <Head label="Client memory · pinned head" size={result.pinBefore!.size} root={result.pinBefore!.root} on={revealed >= 6} />
        <div className="flex flex-col items-center">
          <div className="relative w-full h-[2px] bg-line-2 overflow-hidden">
            <motion.div className="absolute inset-y-0 left-0 bg-lime" animate={{ width: revealed >= 7 ? '100%' : '0%' }} transition={{ duration: 0.6 }} />
          </div>
          <div className={`font-mono text-[16px] mt-2 ${revealed >= 7 ? 'text-lime' : 'text-dim'}`}>
            {revealed >= 7 ? 'consistency proof bridges 16 → 17' : 'stage 7 must bridge these'}
          </div>
        </div>
        <Head label="Registry now · signed tree head" size={view.sth.size} root={view.sth.root} on={revealed >= 5} right />
      </div>

      <AnimatePresence>
        {done && (
          <motion.div
            className="absolute right-[120px] top-[592px] flex items-center gap-4"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ ease }}
          >
            <span className="text-[26px] font-[580] text-lime">Accept</span>
            <span className="font-mono text-[18px] text-mute">pin advances 16 → 17 · it never moves on a failure</span>
          </motion.div>
        )}
      </AnimatePresence>
    </Slide>
  );
}

function Head({ label, size, root, on, right }: { label: string; size: number; root: string; on: boolean; right?: boolean }) {
  return (
    <div className={`transition-opacity duration-500 ${on ? 'opacity-100' : 'opacity-35'} ${right ? 'text-right' : ''}`}>
      <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">{label}</div>
      <div className="font-mono text-[20px] mt-1.5">
        <span className="text-paper">size {size}</span>
        <span className="text-mute"> · root </span>
        <span className={on ? 'text-lime' : 'text-paper/70'}>{root.slice(0, 16)}…</span>
      </div>
    </div>
  );
}
