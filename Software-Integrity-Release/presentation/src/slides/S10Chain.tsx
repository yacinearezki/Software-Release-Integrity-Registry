import { motion } from 'motion/react';
import { Kicker, Reveal, Slide, Tag, Title, ease } from '../components/ui';

const TWICE: [string, string, string][] = [
  ['Append-only', 'server code has one mutation: appendEntry', 'no function writes to an existing entry — the EVM has no edit path'],
  ['Who may write', 'session user = author, signature checked (403 / 400)', 'onlyMaintainer / onlyAdmin modifiers revert inside the EVM'],
  ['Revocation', 'a new signed entry with target_hash', 'a Kind.Revoke entry appended; the publish entry is untouched'],
  ['How a client checks', 'inclusion + consistency proofs, pinned tree head', 'one view call: verifyDownload(product, version, hash)'],
];

const ON = ['SHA-256 file hash (bytes32)', 'product · version', 'author address', 'timestamp'];
const OFF = ['release files', 'Ed25519 maintainer signatures', 'Merkle proofs · tree heads', 'user accounts'];

export default function Chain() {
  return (
    <Slide>
      <div className="flex items-center gap-5">
        <Kicker n={10}>On-chain anchor · why a blockchain</Kicker>
        <Tag tone="lime">implemented · local Hardhat network</Tag>
      </div>
      <Title className="text-[54px]">
        The same two rules, enforced a second time.
        <br />
        <span className="text-paper/45">Append-only history. Explicit roles.</span>
      </Title>

      {/* left: why + the two layers */}
      <div className="absolute left-[120px] top-[330px] w-[1000px]">
        <Reveal>
          <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Why a blockchain fits</div>
          <p className="text-[24px] leading-snug mt-3 text-paper/90">
            The property that matters is <span className="text-lime">write-once history among parties who do not trust each other</span>. A centralised database can always be rewritten by its operator; on a ledger every entry and every role change stays auditable.
          </p>
        </Reveal>
        <Reveal delay={0.15} className="mt-4 rounded-xl border border-amber/35 bg-amber/5 px-5 py-3">
          <span className="font-mono text-[15px] uppercase tracking-[0.14em] text-amber">Honest counter-case</span>
          <p className="text-[20px] leading-snug text-paper/85 mt-1">A team that already trusts its build server needs no chain — a signed database is simpler and enough.</p>
        </Reveal>

        <div className="mt-8 grid grid-cols-[190px_1fr_1fr] gap-x-8 pb-2 border-b border-line-2">
          <span />
          <span className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">Off-chain · transparency log</span>
          <span className="font-mono text-[15px] uppercase tracking-[0.14em] text-lime">On-chain · ReleaseRegistry.sol</span>
        </div>
        {TWICE.map(([k, a, b], i) => (
          <motion.div
            key={k}
            className="grid grid-cols-[190px_1fr_1fr] gap-x-8 py-[10px] border-b border-line"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + 0.07 * i, ease }}
          >
            <span className="text-[19px] text-mute">{k}</span>
            <span className="text-[19px] leading-snug text-paper/80">{a}</span>
            <span className="text-[19px] leading-snug text-paper/95">{b}</span>
          </motion.div>
        ))}
        <p className="text-[18px] text-mute mt-4 leading-snug">
          Neither layer depends on the other being honest: a compromised application server can only lie about what the chain does not store.
        </p>
      </div>

      {/* right: design choices */}
      <div className="absolute left-[1190px] right-[120px] top-[330px]">
        <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-lime">Design choices</div>
        <div className="mt-3 divide-y divide-line border-y border-line">
          <Reveal delay={0.1} className="py-3">
            <div className="text-[16px] font-mono uppercase tracking-[0.12em] text-mute">Platform</div>
            <div className="text-[21px] leading-snug mt-1">Solidity 0.8.24 on the EVM · Hardhat local network, chain id <span className="font-mono">31337</span></div>
            <div className="text-[17px] text-mute mt-1">No public mainnet. No token, payment or incentive.</div>
          </Reveal>
          <Reveal delay={0.18} className="py-3">
            <div className="flex items-center gap-3">
              <span className="text-[16px] font-mono uppercase tracking-[0.12em] text-mute">Consensus</span>
              <Tag tone="amber">single local node</Tag>
            </div>
            <div className="text-[21px] leading-snug mt-1">The Hardhat node mines each transaction itself — no multi-party agreement is exercised.</div>
            <div className="text-[17px] text-mute mt-1">Independent validators are a deployment question, not built.</div>
          </Reveal>
          <Reveal delay={0.26} className="py-3">
            <div className="text-[16px] font-mono uppercase tracking-[0.12em] text-mute">Front end</div>
            <div className="text-[21px] leading-snug mt-1"><span className="font-mono text-[19px]">contract.html</span> · ethers.js v6 · MetaMask</div>
          </Reveal>
        </div>

        <Reveal delay={0.34} className="mt-5 grid grid-cols-2 gap-5">
          <div>
            <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-lime">On chain</div>
            <ul className="mt-2 space-y-1.5">
              {ON.map((t) => <li key={t} className="text-[18px] leading-snug flex gap-2"><span className="text-lime">▪</span>{t}</li>)}
            </ul>
          </div>
          <div>
            <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">Off chain</div>
            <ul className="mt-2 space-y-1.5">
              {OFF.map((t) => <li key={t} className="text-[18px] leading-snug text-paper/75 flex gap-2"><span className="text-mute">▪</span>{t}</li>)}
            </ul>
          </div>
        </Reveal>
        <p className="text-[16px] text-dim mt-3">Only commitments go on chain: hashes only, where privacy matters.</p>
      </div>
    </Slide>
  );
}
