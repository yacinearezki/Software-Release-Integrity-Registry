import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Kicker, Slide, Tag, Title, ease } from '../components/ui';

const LADDER = [
  { who: 'Download mirror', code: 'NO_MATCH', stage: 1 },
  { who: 'Registry, no keys', code: 'BAD_SIGNATURE', stage: 2 },
  { who: 'Server deletes an entry', code: 'NOT_IN_LOG', stage: 4 },
  { who: 'Server replaces its key', code: 'BAD_STH', stage: 5 },
  { who: 'Server disk + signing key', code: 'LOG_REWRITTEN', stage: 7 },
  { who: 'Stolen maintainer key', code: 'passes stage 2 — outside', stage: 8, outside: true },
];

const LIMITS = [
  {
    t: 'Trust on first use',
    why: 'A client with no pin accepts the first view it is given. Stage 6 says so explicitly: there is nothing earlier to compare against.',
    fix: 'Gossip between clients comparing tree heads, as Certificate Transparency monitors do.',
  },
  {
    t: 'Maintainer key compromise',
    why: 'A stolen private key signs a malicious entry that passes stage 2. A signature proves identity, and the identity was stolen. Keys live in browser localStorage and inherit its threat model. The contract has the same blind spot: it checks the role of the calling address, not the intent behind it.',
    fix: 'Hardware-backed keys (HSM / offline signer) and a key-transparency log for registration and rotation, in the manner of CONIKS.',
  },
  {
    t: 'Re-keyed server vs. new clients',
    why: 'A pinned client rejects a changed server key at stage 5. A client without a pin has nothing to compare and accepts a forged first head.',
    fix: 'Same as first use: gossip, or an out-of-band channel for the pin.',
  },
  {
    t: 'One local chain node',
    why: 'The contract runs on a single Hardhat node. Inside it the EVM gives no edit path, but no independent validator exists: whoever runs the only node can restart it and present a fresh chain.',
    fix: 'Deploy to a permissioned network whose validators are run by parties that do not trust each other.',
  },
  {
    t: 'Availability',
    why: 'If the registry is unreachable, verification fails outright. Detection is not the same as service.',
    fix: 'Cache the last tree head and the relevant proofs; verify against the cache offline.',
  },
];

export default function Limits() {
  const [open, setOpen] = useState(0);
  return (
    <Slide>
      <Kicker n={13}>Limitations</Kicker>
      <Title>
        Tamper-evident, <span className="text-paper/45">not tamper-proof.</span>
      </Title>

      <div className="absolute left-[120px] top-[330px] w-[640px]">
        <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">How far each adversary gets</div>
        <p className="text-[24px] leading-snug mt-3 text-paper/90">
          Without a maintainer key, a fully compromised registry can only <span className="text-lime">append</span> correctly signed entries.
        </p>
        <div className="mt-6 flex justify-end gap-0 pr-[2px]" style={{ paddingLeft: 250 }}>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <span key={n} className="font-mono text-[14px] text-dim text-center" style={{ width: 52 }}>{n}</span>
          ))}
        </div>
        <div className="space-y-2.5 mt-1">
          {LADDER.map((l, i) => (
            <motion.div key={l.who} className="flex items-center" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.1, ease }}>
              <div className="w-[250px] shrink-0 pr-3">
                <div className={`text-[19px] leading-tight ${l.outside ? 'text-amber' : 'text-paper/90'}`}>{l.who}</div>
                <div className={`font-mono text-[14px] ${l.outside ? 'text-amber/80' : 'text-threat'}`}>{l.code}</div>
              </div>
              <div className="relative flex" style={{ width: 364 }}>
                <div className="absolute left-[26px] right-[26px] top-1/2 h-px bg-line-2" />
                <motion.div
                  className={`absolute left-[26px] top-1/2 h-[2px] ${l.outside ? 'bg-amber' : 'bg-paper/45'}`}
                  initial={{ width: 0 }}
                  animate={{ width: Math.min(l.stage, 7) * 52 - 52 + (l.outside ? 26 : 0) }}
                  transition={{ duration: 0.6, delay: 0.3 + i * 0.1 }}
                />
                {[1, 2, 3, 4, 5, 6, 7].map((n) => {
                  const stop = !l.outside && n === l.stage;
                  const passed = l.outside || n < l.stage;
                  return (
                    <div key={n} className="relative flex items-center justify-center" style={{ width: 52, height: 30 }}>
                      <span
                        className={`rounded-full ${stop ? 'w-[18px] h-[18px] bg-threat' : passed ? `w-2 h-2 ${l.outside ? 'bg-amber' : 'bg-paper/55'}` : 'w-2 h-2 bg-line-2'}`}
                      />
                    </div>
                  );
                })}
                {l.outside && <span className="absolute -right-[6px] top-1/2 -translate-y-1/2 translate-x-full font-mono text-[14px] text-amber">accepted</span>}
              </div>
            </motion.div>
          ))}
        </div>
        <p className="text-[17px] text-dim mt-6 leading-snug">
          Assumed: SHA-256 and Ed25519 hold; no maintainer key is stolen. The server signing key is deliberately <span className="text-mute">not</span> assumed secret.
        </p>
      </div>

      <div className="absolute left-[840px] right-[120px] top-[322px]">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Outside the guarantee</div>
          <Tag tone="amber">remedies: future work, not implemented</Tag>
        </div>
        <div className="mt-4 space-y-2">
          {LIMITS.map((l, i) => (
            <div key={l.t} className={`rounded-xl border transition-colors ${open === i ? 'border-line-2 bg-ink-2' : 'border-line'}`}>
              <button type="button" onClick={() => setOpen(open === i ? -1 : i)} className="w-full flex items-center gap-4 px-6 h-[62px] text-left">
                <span className="font-mono text-[18px] text-mute">{i + 1}</span>
                <span className="text-[25px] font-[540] flex-1">{l.t}</span>
                <ChevronDown size={22} className={`text-mute transition-transform ${open === i ? 'rotate-180' : ''}`} />
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div
                    className="overflow-hidden"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3, ease }}
                  >
                    <div className="px-6 pb-5 pl-[62px] grid grid-cols-[1fr_1fr] gap-8">
                      <p className="text-[19px] leading-snug text-paper/85">{l.why}</p>
                      <div>
                        <div className="font-mono text-[14px] uppercase tracking-[0.14em] text-amber">Known remedy</div>
                        <p className="text-[19px] leading-snug text-mute mt-1">{l.fix}</p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
        <p className="text-[17px] text-dim mt-5 leading-snug">
          Also documented: the demo build ships a development default for the session secret (cookie attributes and scrypt hashing are unaffected).
        </p>
      </div>
    </Slide>
  );
}
