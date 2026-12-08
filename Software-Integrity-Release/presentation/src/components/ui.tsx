import { motion } from 'motion/react';
import type { ReactNode } from 'react';

export const ease = [0.22, 1, 0.36, 1] as const;

/** a slide's frame: fixed 1920×1080 canvas with generous margins */
export function Slide({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`absolute inset-0 px-[120px] pt-[92px] pb-[110px] ${className}`}>{children}</div>;
}

export function Kicker({ n, children }: { n?: number; children: ReactNode }) {
  return (
    <div className="font-mono text-[20px] tracking-[0.18em] uppercase text-mute flex items-center gap-4">
      {n !== undefined && <span className="text-lime">{String(n).padStart(2, '0')}</span>}
      {n !== undefined && <span className="w-10 h-px bg-line-2" />}
      <span>{children}</span>
    </div>
  );
}

export function Title({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={`text-[66px] leading-[1.04] font-[560] tracking-[-0.035em] text-paper mt-6 ${className}`}>
      {children}
    </h2>
  );
}

/** staggered reveal for slide content */
export function Reveal({ children, delay = 0, className = '', y = 14 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.12 + delay, ease }}
    >
      {children}
    </motion.div>
  );
}

export function CodeChip({ code, tone = 'threat', size = 'md' }: { code: string; tone?: 'threat' | 'lime' | 'amber' | 'mute'; size?: 'sm' | 'md' | 'lg' }) {
  const tones = {
    threat: 'text-threat border-threat/40 bg-threat/8',
    lime: 'text-lime border-lime/40 bg-lime/8',
    amber: 'text-amber border-amber/40 bg-amber/8',
    mute: 'text-mute border-line-2 bg-transparent',
  } as const;
  const sizes = { sm: 'text-[16px] px-2 py-0.5', md: 'text-[19px] px-2.5 py-1', lg: 'text-[30px] px-4 py-1.5' } as const;
  return <span className={`font-mono rounded-md border whitespace-nowrap ${tones[tone]} ${sizes[size]}`}>{code}</span>;
}

export function Tag({ children, tone = 'mute' }: { children: ReactNode; tone?: 'mute' | 'lime' | 'threat' | 'amber' }) {
  const tones = {
    mute: 'text-mute border-line-2',
    lime: 'text-lime border-lime/40',
    threat: 'text-threat border-threat/40',
    amber: 'text-amber border-amber/40',
  } as const;
  return (
    <span className={`font-mono text-[14px] tracking-[0.14em] uppercase border rounded-full px-2.5 py-0.5 ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Btn({
  children, onClick, active = false, disabled = false, tone = 'default', className = '',
}: {
  children: ReactNode; onClick?: () => void; active?: boolean; disabled?: boolean; tone?: 'default' | 'primary' | 'threat'; className?: string;
}) {
  const base = 'inline-flex items-center gap-2.5 rounded-lg border px-4 py-2 text-[20px] font-[500] transition-colors duration-200 select-none disabled:opacity-35 disabled:cursor-not-allowed';
  const look =
    tone === 'primary'
      ? 'bg-lime text-ink border-lime hover:bg-[#d6ff8a]'
      : tone === 'threat'
        ? 'border-threat/50 text-threat hover:bg-threat/10'
        : active
          ? 'border-lime/60 text-lime bg-lime/8'
          : 'border-line-2 text-paper/85 hover:border-paper/40 hover:text-paper';
  return (
    <button type="button" className={`${base} ${look} ${className}`} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

/** monospace hex, optionally highlighting characters that differ from `against` */
export function Hex({ value, against, className = '', group = 0, wrap = 0 }: { value: string; against?: string; className?: string; group?: number; wrap?: number }) {
  const chars = value.split('');
  return (
    <span className={`font-mono break-all ${className}`}>
      {chars.map((c, i) => {
        const diff = against !== undefined && against[i] !== c;
        return (
          <span key={i} className={diff ? 'text-threat' : undefined}>
            {c}
            {wrap > 0 && (i + 1) % wrap === 0 && i < chars.length - 1 ? <br /> : group > 0 && (i + 1) % group === 0 && i < chars.length - 1 ? ' ' : ''}
          </span>
        );
      })}
    </span>
  );
}

export function Illustrative({ children = 'Illustrative data · hashes and signatures computed live in this browser' }: { children?: ReactNode }) {
  return (
    <div className="font-mono text-[15px] tracking-[0.08em] uppercase text-dim flex items-center gap-2">
      <span className="w-1.5 h-1.5 rounded-full bg-amber/70" />
      {children}
    </div>
  );
}
