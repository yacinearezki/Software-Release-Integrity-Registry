import { AnimatePresence, motion } from 'motion/react';
import { Check, Upload, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Btn, CodeChip, Hex, Illustrative, Kicker, Slide, Title, ease } from '../components/ui';
import { bytesToHex, canonicalize, sha256Hex, signBytes, toBytes, verifyBytes } from '../lib/crypto';
import { maintainerKeys, releaseFile } from '../lib/registry';

const TABS = [
  { id: 'sha', name: 'SHA-256', job: 'Fingerprint', why: 'Identity of a release file, of a log entry, and of every Merkle leaf and node. Equal digests are taken to mean equal bytes.' },
  { id: 'ed', name: 'Ed25519', job: 'Authorship', why: 'Only the maintainer can create a record. Deterministic: no per-signature nonce to get wrong. Checked against RFC 8032 vectors.' },
  { id: 'canon', name: 'Canonical JSON', job: 'One byte string', why: 'Signatures cover bytes, not objects. Keys sorted recursively, no whitespace — signer, server and verifier call one function.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function Crypto() {
  const [tab, setTab] = useState<TabId>('sha');
  return (
    <Slide>
      <Kicker n={5}>Cryptographic foundations</Kicker>
      <Title>Three primitives. Each has exactly one job.</Title>

      <div className="absolute left-[120px] top-[320px] w-[560px] space-y-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`w-full text-left rounded-2xl border px-7 py-6 transition-colors duration-200 ${
              tab === t.id ? 'border-lime/60 bg-lime/5' : 'border-line hover:border-line-2'
            }`}
          >
            <div className="flex items-baseline justify-between">
              <span className={`text-[34px] font-[580] tracking-tight ${tab === t.id ? 'text-paper' : 'text-paper/70'}`}>{t.name}</span>
              <span className={`font-mono text-[17px] uppercase tracking-[0.12em] ${tab === t.id ? 'text-lime' : 'text-mute'}`}>{t.job}</span>
            </div>
            <AnimatePresence initial={false}>
              {tab === t.id && (
                <motion.p
                  className="text-[20px] leading-snug text-mute overflow-hidden"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1, marginTop: 10 }}
                  exit={{ height: 0, opacity: 0, marginTop: 0 }}
                  transition={{ duration: 0.3, ease }}
                >
                  {t.why}
                </motion.p>
              )}
            </AnimatePresence>
          </button>
        ))}
      </div>

      <div className="absolute left-[120px] top-[800px] w-[560px]">
        <div className="font-mono text-[15px] uppercase tracking-[0.14em] text-mute">One module, three callers</div>
        <div className="mt-3 flex items-center gap-3">
          <span className="font-mono text-[18px] rounded-lg border border-lime/40 text-lime px-3 py-1.5">shared/crypto.js</span>
          <span className="h-px flex-1 bg-line-2" />
          {['browser', 'server', 'tests'].map((c) => (
            <span key={c} className="font-mono text-[16px] rounded-md border border-line-2 text-paper/80 px-2.5 py-1">{c}</span>
          ))}
        </div>
        <p className="text-[18px] text-mute mt-3 leading-snug">Byte-identical code on every side of every signature — one implementation to audit.</p>
      </div>

      <div className="absolute left-[760px] right-[120px] top-[320px] h-[620px] rounded-2xl border border-line-2 bg-ink-2 p-9">
        <AnimatePresence mode="wait">
          <motion.div key={tab} className="h-full" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}>
            {tab === 'sha' && <ShaDemo />}
            {tab === 'ed' && <EdDemo />}
            {tab === 'canon' && <CanonDemo />}
          </motion.div>
        </AnimatePresence>
      </div>
    </Slide>
  );
}

const ORIGINAL = new TextDecoder().decode(releaseFile('sentinel-agent', '1.1.0'));

function ShaDemo() {
  const [text, setText] = useState(ORIGINAL);
  const [dropped, setDropped] = useState<{ name: string; hash: string; size: number } | null>(null);
  const [over, setOver] = useState(false);
  const base = useMemo(() => sha256Hex(ORIGINAL), []);
  const cur = useMemo(() => sha256Hex(text), [text]);
  const diff = cur.split('').filter((c, i) => c !== base[i]).length;

  const flip = () => {
    const b = toBytes(text).slice();
    b[0] ^= 0x01; // flip the lowest bit of the first byte
    setText(new TextDecoder().decode(b));
  };
  const hashFile = async (f: File) => {
    const buf = new Uint8Array(await f.arrayBuffer());
    const h = crypto.subtle ? bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))) : sha256Hex(buf);
    setDropped({ name: f.name, hash: h, size: f.size });
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between">
        <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Release file bytes — edit them</div>
        <div className="flex gap-2">
          <Btn onClick={flip}>Flip one bit</Btn>
          <Btn onClick={() => setText(ORIGINAL)}>Reset</Btn>
        </div>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="mt-4 h-[100px] w-full resize-none rounded-xl border border-line-2 bg-ink px-5 py-4 font-mono text-[20px] text-paper/90 outline-none focus:border-lime/50"
      />
      <div className="mt-6 space-y-3 font-mono text-[17px]">
        <div className="flex gap-4"><span className="w-[150px] text-mute shrink-0">registered</span><Hex value={base} group={8} className="text-paper/60" /></div>
        <div className="flex gap-4"><span className="w-[150px] text-mute shrink-0">this file</span><Hex value={cur} against={base} group={8} className="text-paper" /></div>
      </div>
      <div className="mt-5 flex items-center gap-4 text-[24px]">
        {diff === 0 ? (
          <><Check className="text-lime" /> <span className="text-lime">Identical digest</span><span className="text-mute text-[20px]">— same bytes</span></>
        ) : (
          <><X className="text-threat" /> <span className="text-threat tnum">{diff} of 64 hex digits differ</span><span className="text-mute text-[20px]">— the avalanche effect</span></>
        )}
      </div>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) hashFile(f); }}
        className={`mt-auto flex items-center gap-5 rounded-xl border border-dashed px-6 py-4 cursor-pointer transition-colors ${over ? 'border-lime bg-lime/5' : 'border-line-2 hover:border-paper/40'}`}
      >
        <Upload size={22} className="text-mute shrink-0" />
        <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) hashFile(f); }} />
        {dropped ? (
          <div className="min-w-0 font-mono text-[16px]">
            <div className="text-paper/80 truncate">{dropped.name} · {dropped.size.toLocaleString()} bytes</div>
            <Hex value={dropped.hash} group={8} className="text-lime" />
          </div>
        ) : (
          <span className="text-[19px] text-mute">Drop any file here to hash it locally — nothing is uploaded.</span>
        )}
      </label>
    </div>
  );
}

function EdDemo() {
  const key = maintainerKeys.bob;
  const signed = useMemo(
    () => ({ project: 'sentinel-agent', version: '1.1.0', file_hash: sha256Hex(ORIGINAL), author: 'bob', date: '2026-10-13T10:00:00.000Z' }),
    [],
  );
  const signature = useMemo(() => signBytes(canonicalize(signed), key.privateKey), [signed, key]);
  const [version, setVersion] = useState(signed.version);
  const presented = { ...signed, version };
  const ok = verifyBytes(signature, canonicalize(presented), key.publicKey);

  return (
    <div className="h-full flex flex-col">
      <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Entry body signed by bob — now try editing it</div>
      <div className="mt-4 rounded-xl border border-line-2 bg-ink px-6 py-5 font-mono text-[19px] leading-[1.7]">
        {Object.entries(presented).map(([k, v]) => (
          <div key={k} className="flex gap-3">
            <span className="text-mute w-[130px] shrink-0">{k}</span>
            {k === 'version' ? (
              <input
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                spellCheck={false}
                className={`bg-transparent border-b outline-none w-[200px] ${version === signed.version ? 'border-lime/50 text-paper' : 'border-threat text-threat'}`}
              />
            ) : (
              <span className="text-paper/85 truncate">{k === 'file_hash' ? String(v).slice(0, 40) + '…' : String(v)}</span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-[150px_1fr] gap-y-2 font-mono text-[17px]">
        <span className="text-mute">public key</span><span className="text-paper/70 break-all">{key.publicKey} <span className="text-dim">(32 B)</span></span>
        <span className="text-mute">signature</span><span className="text-paper/70 break-all">{signature.slice(0, 64)}<br />{signature.slice(64)} <span className="text-dim">(64 B)</span></span>
      </div>
      <div className="mt-auto flex items-center justify-between">
        <div className="flex items-center gap-4 text-[26px] font-[540]">
          {ok ? <><Check className="text-lime" size={28} /> <span className="text-lime">Signature verifies</span></> : <><X className="text-threat" size={28} /> <span className="text-threat">Signature fails</span> <CodeChip code="BAD_SIGNATURE" /></>}
        </div>
        <Illustrative>Illustrative demo key</Illustrative>
      </div>
    </div>
  );
}

function CanonDemo() {
  const a = { project: 'sentinel-agent', version: '1.1.0', author: 'bob' };
  const b = { author: 'bob', version: '1.1.0', project: 'sentinel-agent' };
  const ja = JSON.stringify(a);
  const jb = JSON.stringify(b);
  const ca = canonicalize(a);
  const cb = canonicalize(b);
  return (
    <div className="h-full flex flex-col">
      <div className="font-mono text-[16px] uppercase tracking-[0.14em] text-mute">Same data, built in two key orders</div>
      <div className="mt-5 space-y-3">
        <Line label="JSON.stringify(A)" value={ja} hash={sha256Hex(ja)} />
        <Line label="JSON.stringify(B)" value={jb} hash={sha256Hex(jb)} bad />
      </div>
      <div className="my-4 flex items-center gap-4 text-[22px] text-threat"><X size={24} /> Different bytes → a signature over A does not verify over B</div>
      <div className="space-y-3">
        <Line label="canonicalize(A)" value={ca} hash={sha256Hex(ca)} good />
        <Line label="canonicalize(B)" value={cb} hash={sha256Hex(cb)} good />
      </div>
      <div className="mt-4 flex items-center gap-4 text-[22px] text-lime"><Check size={24} /> Keys sorted recursively, no whitespace → one byte string</div>
      <pre className="mt-auto font-mono text-[15px] text-mute leading-relaxed whitespace-pre-wrap">{`const keys = Object.keys(value).sort();\nreturn '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';`}</pre>
    </div>
  );
}

function Line({ label, value, hash, bad, good }: { label: string; value: string; hash: string; bad?: boolean; good?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-ink px-5 py-2.5 font-mono">
      <div className="flex justify-between text-[15px] text-mute"><span>{label}</span><span>sha256 {hash.slice(0, 16)}…</span></div>
      <div className={`text-[19px] mt-1 ${bad ? 'text-threat' : good ? 'text-lime' : 'text-paper/85'}`}>{value}</div>
    </div>
  );
}
