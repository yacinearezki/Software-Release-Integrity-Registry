import { motion } from 'motion/react';
import logo from '../assets/ensia-light.png';
import { Reveal, ease } from '../components/ui';

const LINES = [
  ['Problem', 'A checksum beside the download falls with the server that hosts it.'],
  ['Approach', 'Signed records · RFC 6962 append-only log · a client that remembers one tree head · a Solidity contract anchoring the same rules on chain.'],
  ['Guarantee', 'Without a maintainer key, the registry can only make history longer. Anything else is detected by a returning client — and a hash written on chain cannot be altered.'],
  ['Limit', 'Trust on first use, stolen maintainer keys, a single local chain node, availability.'],
];

export default function Conclusion() {
  return (
    <div className="absolute inset-0 grid-bg">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_30%,rgba(200,255,101,0.06),transparent_55%)]" />
      <div className="absolute left-[120px] top-[150px]">
        <motion.h2
          className="text-[112px] leading-[0.98] font-[600] tracking-[-0.05em]"
          initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}
        >
          The registry may lie.
        </motion.h2>
        <motion.h2
          className="text-[112px] leading-[0.98] font-[600] tracking-[-0.05em] text-lime"
          initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.5, ease }}
        >
          Now the lie leaves evidence.
        </motion.h2>
      </div>

      <div className="absolute left-[120px] right-[120px] top-[520px] grid grid-cols-4 gap-10">
        {LINES.map(([k, v], i) => (
          <Reveal key={k} delay={1 + i * 0.12} className="border-t border-line-2 pt-5">
            <div className={`font-mono text-[16px] uppercase tracking-[0.14em] ${k === 'Limit' ? 'text-amber' : 'text-mute'}`}>{k}</div>
            <p className="text-[23px] leading-snug mt-3 text-paper/90">{v}</p>
          </Reveal>
        ))}
      </div>

      <Reveal delay={1.8} className="absolute left-[120px] top-[830px] text-[36px] font-[560] tracking-tight">
        Don’t trust the answer. <span className="text-lime">Verify the history.</span>
      </Reveal>
      <Reveal delay={2} className="absolute right-[120px] top-[842px] flex items-center gap-6">
        <span className="font-mono text-[18px] text-mute">Kaizra Yacine · Souhaib Djenane · Taleb Wassim</span>
        <img src={logo} alt="ENSIA" className="h-[28px] w-auto opacity-80" />
      </Reveal>
    </div>
  );
}
