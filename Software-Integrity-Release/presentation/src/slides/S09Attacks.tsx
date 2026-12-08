import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { PipelineRail } from '../components/PipelineRail';
import { CodeChip, Kicker, Slide, Tag, Title, ease } from '../components/ui';
import { scenarios } from '../lib/registry';

export default function Attacks() {
  const [id, setId] = useState(6);
  const [revealed, setRevealed] = useState(0);
  const results = useMemo(() => Object.fromEntries(scenarios.map((s) => [s.id, s.run()])), []);
  const sc = scenarios.find((s) => s.id === id)!;
  const r = results[id];
  const failStage = r.failedAt ?? 7;

  // replay the pipeline each time a scenario is chosen
  useEffect(() => {
    setRevealed(0);
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      setRevealed(n);
      if (n >= failStage) window.clearInterval(t);
    }, 230);
    return () => window.clearInterval(t);
  }, [id, failStage]);

  const caught = revealed >= failStage;
  const failDetail = r.stages[failStage - 1]?.detail;
  const matches = r.code === sc.expectedCode && r.failedAt === sc.expectedStage;

  return (
    <Slide>
      <Kicker n={9}>Threat model · live demonstration</Kicker>
      <Title className="text-[56px]">Eight scenarios. Eight different failure codes.</Title>

      <div className="absolute left-[120px] top-[262px] font-mono text-[17px] text-mute w-[1680px]">
        Adversary may own the mirror and the registry host — storage, signing key, responses. It holds no maintainer key and cannot break SHA-256 or Ed25519.
      </div>

      {/* selector */}
      <div className="absolute left-[120px] top-[318px] w-[600px] space-y-2">
        {scenarios.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setId(s.id)}
            className={`w-full h-[74px] flex items-center gap-4 rounded-xl border px-5 text-left transition-colors duration-200 ${
              id === s.id ? (s.hostile ? 'border-threat/60 bg-threat/6' : 'border-amber/60 bg-amber/6') : 'border-line hover:border-line-2'
            }`}
          >
            <span className={`font-mono text-[20px] w-6 ${id === s.id ? (s.hostile ? 'text-threat' : 'text-amber') : 'text-mute'}`}>{s.id}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[22px] font-[540] leading-tight">{s.title}</span>
              <span className="block text-[16px] text-mute truncate">{s.adversary}</span>
            </span>
            <span className="font-mono text-[15px] text-mute">stage {s.expectedStage}</span>
          </button>
        ))}
      </div>

      {/* detail */}
      <div className="absolute left-[790px] right-[120px] top-[318px] h-[680px] flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div key={id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
            <div className="flex items-center gap-3">
              <Tag tone={sc.hostile ? 'threat' : 'amber'}>{sc.hostile ? 'adversarial' : 'legitimate event'}</Tag>
              <span className="font-mono text-[17px] text-mute">{sc.adversary}</span>
            </div>
            <div className="text-[32px] font-[580] tracking-tight mt-3 leading-tight">{sc.action}</div>
            <div className="mt-5 flex flex-wrap gap-2">
              {sc.changes.map((c) => (
                <span key={c} className="font-mono text-[16px] rounded-md border border-line-2 px-3 py-1 text-paper/80">{c}</span>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="mt-12">
          <PipelineRail results={r.stages} revealed={revealed} width={1010} compact legit={!sc.hostile} />
        </div>

        <div className="border-t border-line pt-5 min-h-[190px]">
          <AnimatePresence mode="wait">
            {caught && (
              <motion.div key={id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }}>
                <div className="flex items-center gap-5">
                  <CodeChip code={r.code ?? 'ACCEPTED'} tone={sc.hostile ? 'threat' : 'amber'} size="lg" />
                  <span className="text-[24px] text-paper/85">{sc.hostile ? 'caught' : 'reported'} at stage {r.failedAt}</span>
                  <span className={`ml-auto font-mono text-[15px] ${matches ? 'text-lime' : 'text-threat'}`}>{matches ? '✓ matches the documented result' : '✗ differs from documentation'}</span>
                </div>
                <div className="font-mono text-[17px] text-mute mt-3">{failDetail}</div>
                <p className="text-[25px] leading-snug mt-4 text-paper/90">{sc.lesson}</p>
                <div className="mt-6 flex gap-10 font-mono text-[17px]">
                  <span><span className="text-mute">client pin </span><span className="text-paper">size {r.pinBefore?.size}</span></span>
                  <span><span className="text-mute">registry serves </span><span className="text-paper">size {r.logSize}</span></span>
                  <span><span className="text-mute">pin after </span><span className={r.accepted ? 'text-lime' : 'text-paper'}>{r.accepted ? 'advanced' : 'unchanged'}</span></span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-auto font-mono text-[15px] text-dim">
          Client pinned the clean head (size 16) · verdicts computed live · project demo: <span className="text-mute">npm run demo</span>
        </div>
      </div>
    </Slide>
  );
}
