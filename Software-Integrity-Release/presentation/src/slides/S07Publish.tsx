import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, CornerLeftUp, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Btn, CodeChip, Illustrative, Kicker, Slide, Tag, Title, ease } from '../components/ui';
import { canonicalize, verifyBytes } from '../lib/crypto';
import { Entry, ReleaseBody, RevokeBody, appendEntry, isRevoke, maintainerKeys, releaseBody, seedLog, signBody } from '../lib/registry';

const STEPS = [
  { n: 1, t: 'Choose file', d: 'read as raw bytes — never uploaded', where: 'browser' },
  { n: 2, t: 'Hash', d: 'SHA-256 → file_hash', where: 'browser' },
  { n: 3, t: 'Build body', d: 'project, version, file_hash, author, date', where: 'browser' },
  { n: 4, t: 'Sign', d: 'canonical JSON → Ed25519, key stays local', where: 'browser' },
  { n: 5, t: 'Submit', d: 'body + signature → POST /api/register', where: 'wire' },
  { n: 6, t: 'Append', d: 'server re-verifies, sets prev + hash', where: 'server' },
];

const PRESETS = [
  { id: 'ok', label: 'Honest maintainer' },
  { id: 'imp', label: 'Publish as someone else' },
  { id: 'tamper', label: 'Body altered after signing' },
  { id: 'dup', label: 'Re-publish a version' },
] as const;
type Preset = (typeof PRESETS)[number]['id'];

const SESSION = 'alice';

function simulate(preset: Preset) {
  const log = seedLog();
  let body: ReleaseBody = releaseBody('lab-scheduler', preset === 'dup' ? '1.3.0' : '1.4.0', SESSION, '2026-11-19T09:00:00.000Z');
  if (preset === 'imp') body = { ...body, author: 'bob' };
  const signature = signBody(body, SESSION); // signed with alice's own key in her browser
  if (preset === 'tamper') body = { ...body, version: '1.4.1' };

  const gates: { t: string; code: string; ok: boolean | null }[] = [
    { t: 'Field formats are valid', code: '', ok: true },
    { t: 'author equals the session user', code: '403', ok: null },
    { t: 'Signature verifies against the stored key', code: '400', ok: null },
    { t: 'project + version is new', code: '409', ok: null },
  ];
  const stop = (i: number) => { gates[i].ok = false; return { gates, appended: null as Entry | null, size: log.length }; };
  if (body.author !== SESSION) return stop(1);
  gates[1].ok = true;
  if (!verifyBytes(signature, canonicalize(body), maintainerKeys[SESSION].publicKey)) return stop(2);
  gates[2].ok = true;
  if (log.some((e) => !isRevoke(e) && e.project === body.project && e.version === body.version)) return stop(3);
  gates[3].ok = true;
  const appended = appendEntry(log, body, signature);
  return { gates, appended, size: log.length };
}

export default function Publish() {
  const [preset, setPreset] = useState<Preset>('ok');
  const sim = useMemo(() => simulate(preset), [preset]);
  const [revoked, setRevoked] = useState(false);

  const rev = useMemo(() => {
    const log = seedLog();
    const target = log[3];
    const rb: RevokeBody = { project: target.project, version: target.version, revoke: true, target_hash: target.hash, reason: 'build was signed with a stale toolchain', author: 'bob', date: '2026-11-08T10:14:00.000Z' };
    const r = appendEntry(log, rb, signBody(rb, 'bob'));
    return { target, r };
  }, []);

  return (
    <Slide>
      <Kicker n={7}>Publishing & revocation</Kicker>
      <Title className="text-[56px]">The browser signs. The server trusts none of it.</Title>

      {/* six steps */}
      <div className="absolute left-[120px] right-[120px] top-[270px] flex items-stretch gap-2">
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center gap-2 flex-1">
            <motion.div
              className={`flex-1 h-[136px] rounded-xl border px-4 py-3 ${s.where === 'server' ? 'border-lime/45 bg-lime/5' : s.where === 'wire' ? 'border-dashed border-line-2' : 'border-line-2 bg-ink-2'}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.08, ease }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-mute text-[17px]">{s.n}</span>
                <Tag tone={s.where === 'server' ? 'lime' : 'mute'}>{s.where}</Tag>
              </div>
              <div className="text-[22px] font-[560] mt-1">{s.t}</div>
              <div className="text-[16px] text-mute mt-0.5 leading-snug">{s.d}</div>
            </motion.div>
            {i < STEPS.length - 1 && <ArrowRight size={18} className="text-dim shrink-0" />}
          </div>
        ))}
      </div>

      {/* request simulator */}
      <div className="absolute left-[120px] top-[444px] w-[960px]">
        <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Server-side re-verification · session user <span className="text-paper">alice</span></div>
        <div className="flex gap-2 mt-4">
          {PRESETS.map((p) => (
            <Btn key={p.id} active={preset === p.id} onClick={() => setPreset(p.id)} className="!text-[17px] !px-3">{p.label}</Btn>
          ))}
        </div>
        <div className="mt-6 space-y-2.5">
          {sim.gates.map((g, i) => (
            <motion.div
              key={`${preset}-${i}`}
              className={`flex items-center gap-4 rounded-xl border px-5 h-[54px] ${g.ok === false ? 'border-threat/60 bg-threat/6' : g.ok ? 'border-line' : 'border-line opacity-35'}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: g.ok === null ? 0.35 : 1, x: 0 }}
              transition={{ delay: i * 0.12, ease }}
            >
              {g.ok === false ? <X className="text-threat" size={22} /> : g.ok ? <Check className="text-lime" size={22} /> : <span className="w-[22px] text-center text-dim">·</span>}
              <span className="text-[21px] flex-1">{g.t}</span>
              <span className={`font-mono text-[18px] ${g.ok === false ? 'text-threat' : 'text-dim'}`}>{g.ok === false ? `reject ${g.code}` : g.code ? `else ${g.code}` : 'checked first'}</span>
            </motion.div>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={preset} className="mt-5 h-[70px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
            {sim.appended ? (
              <div className="font-mono text-[17px] leading-relaxed">
                <div className="text-lime">appendEntry → entry #{sim.size - 1} · log size {sim.size}</div>
                <div className="text-mute">prev {sim.appended.prev.slice(0, 20)}… · hash {sim.appended.hash.slice(0, 20)}…</div>
              </div>
            ) : (
              <div className="text-[20px] text-mute leading-snug">Rejected before storage. A malicious client cannot mint an entry: it needs a signature the server checks against a key the client does not control.</div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* revocation */}
      <div className="absolute left-[1160px] right-[120px] top-[444px]">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Revocation = a new entry</div>
          <Btn tone={revoked ? 'default' : 'primary'} onClick={() => setRevoked((v) => !v)} className="text-[18px]">{revoked ? 'Reset' : 'Revoke entry #3'}</Btn>
        </div>
        <div className="mt-5 relative">
          <LogRow i={3} title={`${rev.target.project} ${rev.target.version}`} sub={`hash ${rev.target.hash.slice(0, 12)}…`} flagged={revoked} />
          <div className="pl-6 py-1 font-mono text-[16px] text-dim">⋮ entries #4 – #15 unchanged</div>
          <AnimatePresence>
            {revoked && (
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease }}>
                <div className="rounded-xl border border-amber/50 bg-amber/5 px-5 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[21px] font-[540]"><span className="font-mono text-mute mr-2">#16</span>revoke: true</span>
                    <Tag tone="amber">signed by bob</Tag>
                  </div>
                  <div className="font-mono text-[15px] text-mute mt-1 flex items-center gap-1.5">
                    <CornerLeftUp size={16} className="text-amber" /> target_hash {(rev.r as Entry & RevokeBody).target_hash.slice(0, 12)}… → #3
                  </div>
                  <div className="text-[16px] text-paper/70 mt-1">“{(rev.r as Entry & RevokeBody).reason}”</div>
                </div>
                <div className="mt-4 text-[18px] text-mute leading-snug">
                  Accepted only from the original author or an admin (<span className="font-mono">403</span>), only if the target exists (<span className="font-mono">404</span>), only with a valid signature (<span className="font-mono">400</span>).
                </div>
                <div className="mt-3 flex items-center gap-3 text-[18px]"><span className="text-mute">Verifiers stop at stage 3:</span> <CodeChip code="REVOKED" tone="amber" size="sm" /></div>
              </motion.div>
            )}
          </AnimatePresence>
          {!revoked && (
            <p className="text-[20px] text-paper/80 leading-snug mt-2">
              Deleting would break the append-only rule — and a deletion is indistinguishable from a compromise. Both entries stay; the revocation is itself a leaf covered by the tree.
            </p>
          )}
        </div>
      </div>

      {/* the append-only log, as a strip */}
      <div className="absolute left-[1160px] right-[120px] top-[878px]">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[15px] uppercase tracking-[0.12em] text-mute whitespace-nowrap">registry.json · {revoked ? 17 : 16} entries</span>
          <Illustrative>Illustrative</Illustrative>
        </div>
        <svg width={640} height={60} className="mt-2" aria-label="append-only log">
          {Array.from({ length: revoked ? 17 : 16 }, (_, i) => {
            const x = i * 37;
            const target = i === 3;
            const rv = i === 16;
            return (
              <motion.rect
                key={i}
                x={x + 1} y={1} width={31} height={24} rx={4}
                fill={rv ? 'rgba(242,193,78,0.25)' : '#16171b'}
                stroke={rv || (target && revoked) ? '#F2C14E' : 'rgba(242,240,233,0.25)'}
                strokeWidth={1.3}
                initial={rv ? { opacity: 0, x: 20 } : false}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4 }}
              />
            );
          })}
          {revoked && (
            <motion.path
              d={`M ${16 * 37 + 16} 27 C ${16 * 37 + 16} 58, ${3 * 37 + 16} 58, ${3 * 37 + 16} 29`}
              fill="none" stroke="#F2C14E" strokeWidth={1.6} strokeDasharray="5 5"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, delay: 0.2 }}
            />
          )}
          <text x={3 * 37 + 16} y={18} textAnchor="middle" fontSize={13} fill={revoked ? '#F2C14E' : '#888D98'} fontFamily="Geist Mono Variable, monospace">3</text>
          {revoked && <text x={16 * 37 + 16} y={18} textAnchor="middle" fontSize={13} fill="#F2C14E" fontFamily="Geist Mono Variable, monospace">16</text>}
        </svg>
      </div>
    </Slide>
  );
}

function LogRow({ i, title, sub, flagged }: { i: number; title: string; sub: string; flagged: boolean }) {
  return (
    <div className={`rounded-xl border px-5 py-3 transition-colors duration-300 ${flagged ? 'border-amber/40' : 'border-line-2'} bg-ink-2`}>
      <div className="flex items-center justify-between">
        <span className="text-[21px] font-[540]"><span className="font-mono text-mute mr-2">#{i}</span>{title}</span>
        <Tag tone={flagged ? 'amber' : 'mute'}>{flagged ? 'revoked · still in log' : 'release'}</Tag>
      </div>
      <div className="font-mono text-[15px] text-mute mt-1">{sub}</div>
    </div>
  );
}

