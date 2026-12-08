import { motion } from 'motion/react';
import { Check, Minus, X } from 'lucide-react';
import { STAGES, StageResult } from '../lib/registry';

const GROUPS = [
  { name: 'The entry', from: 1, to: 3 },
  { name: 'The registry’s claims', from: 4, to: 5 },
  { name: 'Memory vs. the present', from: 6, to: 7 },
];

/**
 * Seven stages across `width` px. `revealed` = how many stages have run so far.
 * A failing stage is shown red (or amber when `legit` — the revocation case).
 */
export function PipelineRail({
  results, revealed, width, selected, onSelect, compact = false, legit = false,
}: {
  results: StageResult[] | null;
  revealed: number;
  width: number;
  selected?: number;
  onSelect?: (n: number) => void;
  compact?: boolean;
  legit?: boolean;
}) {
  const step = width / 7;
  const cx = (n: number) => step * (n - 1) + step / 2;
  const r = compact ? 24 : 32;
  const failAt = results?.find((s) => s.status === 'fail')?.stage;
  const lastShown = Math.min(revealed, failAt ?? 7);
  const fillTo = lastShown > 0 ? cx(lastShown) : 0;
  const red = legit ? '#F2C14E' : '#F0625A';

  return (
    <div className="relative" style={{ width, height: compact ? 150 : 210 }}>
      {!compact &&
        GROUPS.map((g) => (
          <div key={g.name} className="absolute top-0 flex flex-col items-center" style={{ left: cx(g.from) - step / 2 + 10, width: step * (g.to - g.from + 1) - 20 }}>
            <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">{g.name}</div>
            <div className="w-full h-2 mt-2 border-t border-x border-line-2 rounded-t-md" />
          </div>
        ))}
      <div className="absolute left-0" style={{ top: compact ? 0 : 52, width, height: r * 2 }}>
        <div className="absolute h-px bg-line-2" style={{ left: cx(1), width: cx(7) - cx(1), top: r }} />
        <motion.div
          className="absolute h-[2px]"
          style={{ left: cx(1), top: r - 0.5, background: failAt && revealed >= failAt ? `linear-gradient(90deg,#C8FF65,${red})` : '#C8FF65' }}
          animate={{ width: Math.max(0, fillTo - cx(1)) }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
        />
        {STAGES.map((s) => {
          const res = results?.[s.n - 1];
          const shown = s.n <= revealed && res && res.status !== 'idle';
          const status = shown ? res!.status : 'idle';
          const color = status === 'pass' ? '#C8FF65' : status === 'fail' ? red : status === 'skip' ? '#888D98' : 'rgba(242,240,233,0.25)';
          const isSel = selected === s.n;
          return (
            <button
              key={s.n}
              type="button"
              onClick={() => onSelect?.(s.n)}
              disabled={!onSelect}
              className="absolute -translate-x-1/2 flex flex-col items-center disabled:cursor-default"
              style={{ left: cx(s.n), top: 0 }}
              aria-label={`Stage ${s.n}: ${s.name}`}
            >
              <motion.div
                className="rounded-full flex items-center justify-center border-2 bg-ink"
                style={{ width: r * 2, height: r * 2 }}
                animate={{ borderColor: color, backgroundColor: status === 'fail' ? `${red}22` : status === 'pass' ? 'rgba(200,255,101,0.08)' : '#101114', scale: isSel ? 1.12 : 1 }}
                transition={{ duration: 0.3 }}
              >
                {status === 'pass' ? <Check size={compact ? 20 : 26} color={color} strokeWidth={2.5} /> : status === 'fail' ? <X size={compact ? 20 : 26} color={color} strokeWidth={2.5} /> : status === 'skip' ? <Minus size={compact ? 20 : 24} color={color} /> : (
                  <span className="font-mono text-paper/60" style={{ fontSize: compact ? 18 : 22 }}>{s.n}</span>
                )}
              </motion.div>
              <div className={`mt-3 text-center leading-tight ${isSel ? 'text-paper' : 'text-paper/75'}`} style={{ fontSize: compact ? 16 : 20, width: step - 12 }}>
                {s.name}
              </div>
              {!compact && (
                <div className="mt-1.5 font-mono text-[14px] text-dim text-center leading-tight" style={{ width: step - 8 }}>
                  {s.code}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
