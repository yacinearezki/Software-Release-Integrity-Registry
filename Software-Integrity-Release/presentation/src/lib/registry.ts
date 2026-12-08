// In-browser simulation of the registry, re-implemented from the documented
// design (report §4–6, guide ch. 3–9). All data is ILLUSTRATIVE; the hashes,
// signatures and proofs are computed for real, and the verdicts are derived by
// running the pipeline — nothing here is a hard-coded result.
import {
  Keypair, canonicalize, demoKeypair, sha256Hex, signBytes, toBytes, verifyBytes,
} from './crypto';
import { consistencyProof, inclusionProof, leafHash, rootOf, verifyConsistency, verifyInclusion } from './merkle';

export const GENESIS_PREV = '0'.repeat(64);

export interface ReleaseBody {
  project: string;
  version: string;
  file_hash: string;
  author: string;
  date: string;
}
export interface RevokeBody {
  project: string;
  version: string;
  revoke: true;
  target_hash: string;
  reason: string;
  author: string;
  date: string;
}
export type Body = ReleaseBody | RevokeBody;
export type Entry = Body & { prev: string; hash: string; signature: string };

export interface STH {
  root: string;
  size: number;
  timestamp: string;
  signature: string;
}

export const isRevoke = (e: Body): e is RevokeBody => (e as RevokeBody).revoke === true;

/** the maintainer-signed body: no prev, hash or signature */
export function entryBody(e: Body | Entry): Body {
  const { prev: _p, hash: _h, signature: _s, ...rest } = e as Entry;
  void _p; void _h; void _s;
  return rest as Body;
}

export const leafOf = (e: Body | Entry) => leafHash(canonicalize(entryBody(e)));

/** append-only: the only mutation (mirrors server/storage.js appendEntry) */
export function appendEntry(log: Entry[], body: Body, signature: string): Entry {
  const clean: Body & { prev: string; hash?: string } = { ...entryBody(body), prev: log.length ? log[log.length - 1].hash : GENESIS_PREV };
  const hash = sha256Hex(canonicalize(clean));
  const stored = { ...clean, hash, signature } as Entry;
  log.push(stored);
  return stored;
}

/** the attacker's tool: recompute every prev/hash down the chain */
export function rebuildChain(log: Entry[]): Entry[] {
  const out: Entry[] = [];
  for (const e of log) appendEntry(out, entryBody(e), e.signature);
  return out;
}

// ---------- illustrative actors ----------
export const MAINTAINERS = ['alice', 'bob', 'carol'] as const;
export const maintainerKeys: Record<string, Keypair> = Object.fromEntries(
  MAINTAINERS.map((m) => [m, demoKeypair('maintainer:' + m)]),
);
export const SERVER_KEY = demoKeypair('registry-server');
/** compiled into the client configuration (shared/config.js in the project) */
export const PINNED_SERVER_PUBKEY = SERVER_KEY.publicKey;

export const releaseFile = (project: string, version: string) =>
  toBytes(`${project} v${version}\nillustrative release artifact for the presentation\n`);

const SEED: [string, string, string][] = [
  ['sentinel-agent', '1.0.0', 'bob'],
  ['lab-scheduler', '0.9.0', 'alice'],
  ['robotics-firmware', '2.0.0', 'carol'],
  ['sentinel-agent', '1.0.1', 'bob'],
  ['lab-scheduler', '1.0.0', 'alice'],
  ['club-website', '3.2.0', 'carol'],
  ['sentinel-agent', '1.1.0', 'bob'],
  ['robotics-firmware', '2.1.0', 'carol'],
  ['lab-scheduler', '1.1.0', 'alice'],
  ['club-website', '3.3.0', 'carol'],
  ['sentinel-agent', '1.2.0', 'bob'],
  ['lab-scheduler', '1.2.0', 'alice'],
  ['robotics-firmware', '2.2.0', 'carol'],
  ['club-website', '3.4.0', 'carol'],
  ['sentinel-agent', '1.3.0', 'bob'],
  ['lab-scheduler', '1.3.0', 'alice'],
];

const day = (i: number) => new Date(Date.UTC(2026, 9, 1 + i * 2, 10, 0, 0)).toISOString();

export function releaseBody(project: string, version: string, author: string, date: string): ReleaseBody {
  return { project, version, file_hash: sha256Hex(releaseFile(project, version)), author, date };
}
export const signBody = (b: Body, author: string) =>
  signBytes(canonicalize(entryBody(b)), maintainerKeys[author].privateKey);

let seeded: Entry[] | null = null;
export function seedLog(): Entry[] {
  if (!seeded) {
    const log: Entry[] = [];
    SEED.forEach(([p, v, a], i) => {
      const b = releaseBody(p, v, a, day(i));
      appendEntry(log, b, signBody(b, a));
    });
    seeded = log;
  }
  return seeded.map((e) => ({ ...e }));
}

export function signedTreeHead(log: Entry[], key: Keypair, timestamp: string): STH {
  const root = rootOf(log.map(leafOf));
  const size = log.length;
  const signature = signBytes(canonicalize({ root, size, timestamp }), key.privateKey);
  return { root, size, timestamp, signature };
}

// ---------- what a (possibly lying) registry serves ----------
export interface RegistryView {
  log: Entry[];
  users: Record<string, string>;
  servedPubKey: string;
  sth: STH;
  inclusion: (index: number) => string[];
  consistency: (m: number) => string[];
}

export function honestView(log: Entry[], key: Keypair = SERVER_KEY, ts = '2026-11-20T12:00:00.000Z'): RegistryView {
  const leaves = log.map(leafOf);
  return {
    log,
    users: Object.fromEntries(MAINTAINERS.map((m) => [m, maintainerKeys[m].publicKey])),
    servedPubKey: key.publicKey,
    sth: signedTreeHead(log, key, ts),
    inclusion: (i) => inclusionProof(i, leaves),
    consistency: (m) => consistencyProof(m, leaves),
  };
}

// ---------- the seven-stage pipeline (mirrors shared/pipeline.js) ----------
export type Code =
  | 'NO_MATCH' | 'BAD_SIGNATURE' | 'REVOKED' | 'NOT_IN_LOG' | 'BAD_STH'
  | 'LOG_SHRANK' | 'SPLIT_VIEW' | 'LOG_REWRITTEN';

export type StageStatus = 'pass' | 'fail' | 'skip' | 'idle';
export interface StageResult {
  stage: number;
  status: StageStatus;
  detail: string;
  code?: Code;
}
export interface PipelineResult {
  stages: StageResult[];
  accepted: boolean;
  code?: Code;
  failedAt?: number;
  pinBefore: STH | null;
  pinAfter: STH | null;
}

export interface VerifyInput {
  file?: Uint8Array; // verify page: a dropped file
  remembered?: { entry: Entry; index: number }; // history page: stage 1 omitted
}

const s = (h: string) => h.slice(0, 10) + '…';

export function runPipeline(view: RegistryView, input: VerifyInput, pin: STH | null): PipelineResult {
  const stages: StageResult[] = [];
  const done = (accepted: boolean, code?: Code): PipelineResult => {
    for (let k = stages.length + 1; k <= 7; k++) stages.push({ stage: k, status: 'idle', detail: 'not reached' });
    const failed = stages.find((x) => x.status === 'fail');
    return { stages, accepted, code, failedAt: failed?.stage, pinBefore: pin, pinAfter: accepted ? view.sth : pin };
  };
  const fail = (stage: number, code: Code, detail: string) => {
    stages.push({ stage, status: 'fail', code, detail });
    return done(false, code);
  };

  // Stage 1 — hash the local file, match a non-revocation entry
  let entry: Entry | undefined;
  let index = -1;
  if (input.file) {
    const fh = sha256Hex(input.file);
    index = view.log.findIndex((e) => !isRevoke(e) && (e as ReleaseBody).file_hash === fh);
    if (index < 0) return fail(1, 'NO_MATCH', `sha256(file) = ${s(fh)} matches no release in the log`);
    entry = view.log[index];
    stages.push({ stage: 1, status: 'pass', detail: `sha256(file) = ${s(fh)} = file_hash of entry #${index}` });
  } else if (input.remembered) {
    entry = input.remembered.entry;
    index = input.remembered.index;
    stages.push({ stage: 1, status: 'skip', detail: `history view: entry #${index} already known, no file at hand` });
  } else {
    return fail(1, 'NO_MATCH', 'nothing to verify');
  }

  // Stage 2 — maintainer signature over canonical bytes rebuilt locally
  const body = entryBody(entry);
  const pub = view.users[body.author];
  if (!pub || !verifyBytes(entry.signature, canonicalize(body), pub))
    return fail(2, 'BAD_SIGNATURE', `signature by ${body.author} does not verify over the canonical body`);
  stages.push({ stage: 2, status: 'pass', detail: `Ed25519 signature by ${body.author} verifies over canonical body` });

  // Stage 3 — revocation scan
  const rev = view.log.find((e) => isRevoke(e) && e.target_hash === entry!.hash) as (RevokeBody & Entry) | undefined;
  if (rev) return fail(3, 'REVOKED', `revoked by ${rev.author}: "${rev.reason}"`);
  stages.push({ stage: 3, status: 'pass', detail: 'no revocation entry targets this entry' });

  // Stage 4 — inclusion proof of LH(body) against the STH root
  const leaf = leafHash(canonicalize(body));
  const proof = view.inclusion(index);
  if (!verifyInclusion(leaf, index, view.sth.size, proof, view.sth.root))
    return fail(4, 'NOT_IN_LOG', `audit path (${proof.length} hash${proof.length === 1 ? '' : 'es'}) does not rebuild root ${s(view.sth.root)}`);
  stages.push({ stage: 4, status: 'pass', detail: `${proof.length} sibling hash${proof.length === 1 ? '' : 'es'} rebuild${proof.length === 1 ? 's' : ''} root ${s(view.sth.root)}` });

  // Stage 5 — served key equals pinned key; head signature verifies
  if (view.servedPubKey !== PINNED_SERVER_PUBKEY)
    return fail(5, 'BAD_STH', `served server key ${s(view.servedPubKey)} ≠ pinned key ${s(PINNED_SERVER_PUBKEY)}`);
  const { root, size, timestamp, signature } = view.sth;
  if (!verifyBytes(signature, canonicalize({ root, size, timestamp }), PINNED_SERVER_PUBKEY))
    return fail(5, 'BAD_STH', 'tree head signature does not verify under the pinned key');
  stages.push({ stage: 5, status: 'pass', detail: `key matches pin; head signature over {root, size, timestamp} verifies` });

  // Stage 6 — load pin (trust on first use if none)
  let current = pin;
  if (!current) {
    current = view.sth;
    stages.push({ stage: 6, status: 'pass', detail: `no pin: current head (size ${size}) becomes the pin — trust on first use` });
  } else {
    stages.push({ stage: 6, status: 'pass', detail: `pinned head loaded: size ${current.size}, root ${s(current.root)}` });
  }

  // Stage 7 — memory against the present
  if (current.size > size) return fail(7, 'LOG_SHRANK', `pinned size ${current.size} > current size ${size}: history disappeared`);
  if (current.size === size) {
    if (current.root !== root) return fail(7, 'SPLIT_VIEW', `same size ${size}, different roots: two histories exist`);
    stages.push({ stage: 7, status: 'pass', detail: `same size ${size}, same root: nothing changed` });
  } else {
    const cp = view.consistency(current.size);
    if (!verifyConsistency(current.size, size, current.root, root, cp))
      return fail(7, 'LOG_REWRITTEN', `no consistency proof bridges pinned root (size ${current.size}) to size ${size}`);
    stages.push({ stage: 7, status: 'pass', detail: `consistency proof (${cp.length} hash${cp.length === 1 ? '' : 'es'}) ${current.size} → ${size}: log only grew` });
  }
  return done(true);
}

// ---------- the eight documented scenarios ----------
export interface Scenario {
  id: number;
  title: string;
  adversary: string;
  action: string;
  expectedStage: number;
  expectedCode: Code;
  hostile: boolean;
  changes: string[];
  lesson: string;
  run: () => PipelineResult & { logSize: number };
}

const CLEAN_TS = '2026-11-01T09:00:00.000Z';
const LATER_TS = '2026-11-20T12:00:00.000Z';

function cleanPin(): STH {
  return signedTreeHead(seedLog(), SERVER_KEY, CLEAN_TS);
}
const fileOf = (log: Entry[], i: number) => releaseFile(log[i].project, log[i].version);

function withSize(r: PipelineResult, view: RegistryView) {
  return { ...r, logSize: view.sth.size };
}

export const scenarios: Scenario[] = [
  {
    id: 1, title: 'Tampered download', adversary: 'Download mirror', hostile: true,
    action: 'Flips one byte of a release file on disk',
    expectedStage: 1, expectedCode: 'NO_MATCH',
    changes: ['1 byte of sentinel-agent v1.1.0 on the mirror'],
    lesson: 'The local hash anchors everything: modified bytes match no signed release.',
    run: () => {
      const log = seedLog();
      const file = fileOf(log, 6).slice();
      file[0] ^= 0x01;
      const v = honestView(log);
      return withSize(runPipeline(v, { file }, cleanPin()), v);
    },
  },
  {
    id: 2, title: 'Edited record', adversary: 'Registry (no keys)', hostile: true,
    action: 'Edits an entry’s version field, keeps the original signature',
    expectedStage: 2, expectedCode: 'BAD_SIGNATURE',
    changes: ['entry #6 version 1.1.0 → 9.9.9', 'signature left untouched'],
    lesson: 'Any edit to a signed body breaks the maintainer signature.',
    run: () => {
      const log = seedLog();
      const file = fileOf(log, 6);
      log[6] = { ...log[6], version: '9.9.9' } as Entry;
      const v = honestView(rebuildChain(log));
      return withSize(runPipeline(v, { file }, cleanPin()), v);
    },
  },
  {
    id: 3, title: 'Legitimate revocation', adversary: 'Maintainer (legitimate)', hostile: false,
    action: 'Revokes a compromised release through the API',
    expectedStage: 3, expectedCode: 'REVOKED',
    changes: ['new signed entry #16: revoke = true, target_hash → entry #3'],
    lesson: 'An authorised withdrawal is reported as clearly as an intrusion, with its reason.',
    run: () => {
      const log = seedLog();
      const target = log[3];
      const rb: RevokeBody = {
        project: target.project, version: target.version, revoke: true, target_hash: target.hash,
        reason: 'build was signed with a stale toolchain', author: 'bob', date: '2026-11-08T10:14:00.000Z',
      };
      appendEntry(log, rb, signBody(rb, 'bob'));
      const v = honestView(log);
      return withSize(runPipeline(v, { file: fileOf(seedLog(), 3) }, cleanPin()), v);
    },
  },
  {
    id: 4, title: 'Deleted entry', adversary: 'Compromised server', hostile: true,
    action: 'Deletes an entry the client remembers (re-checked from the history view)',
    expectedStage: 4, expectedCode: 'NOT_IN_LOG',
    changes: ['entry #9 removed from the log', 'tree recomputed over the remaining 15 entries'],
    lesson: 'A server that deleted an entry cannot produce an inclusion proof for it.',
    run: () => {
      const log = seedLog();
      const remembered = { entry: log[9], index: 9 };
      log.splice(9, 1);
      const v = honestView(rebuildChain(log));
      return withSize(runPipeline(v, { remembered }, cleanPin()), v);
    },
  },
  {
    id: 5, title: 'Re-keyed server', adversary: 'Compromised server', hostile: true,
    action: 'Replaces the server key pair and forges the tree head',
    expectedStage: 5, expectedCode: 'BAD_STH',
    changes: ['new server key pair', 'tree head signed by the attacker key'],
    lesson: 'The server key is pinned out of band; a new identity is itself the alarm.',
    run: () => {
      const log = seedLog();
      const v = honestView(log, demoKeypair('attacker-server'));
      return withSize(runPipeline(v, { file: fileOf(log, 2) }, cleanPin()), v);
    },
  },
  {
    id: 6, title: 'Full rewrite', adversary: 'Server disk + signing key', hostile: true,
    action: 'Edits entry 12, rehashes the chain, rebuilds the tree, re-signs, keeps appending',
    expectedStage: 7, expectedCode: 'LOG_REWRITTEN',
    changes: ['entry #12 file_hash rewritten', 'every prev/hash recomputed', 'tree rebuilt, head re-signed with the genuine key', 'one legitimate release appended: 16 → 17'],
    lesson: 'The server is internally consistent and still loses: the client’s pinned root cannot be bridged.',
    run: () => {
      const log = seedLog();
      log[12] = { ...log[12], file_hash: sha256Hex('malicious build') } as Entry;
      const rewritten = rebuildChain(log);
      const nb = releaseBody('lab-scheduler', '1.4.0', 'alice', '2026-11-19T09:00:00.000Z');
      appendEntry(rewritten, nb, signBody(nb, 'alice'));
      const v = honestView(rewritten, SERVER_KEY, LATER_TS);
      return withSize(runPipeline(v, { file: fileOf(rewritten, 4) }, cleanPin()), v);
    },
  },
  {
    id: 7, title: 'Truncated log', adversary: 'Compromised server', hostile: true,
    action: 'Truncates the log to hide recent releases',
    expectedStage: 7, expectedCode: 'LOG_SHRANK',
    changes: ['last 4 entries dropped: 16 → 12', 'head re-signed for size 12'],
    lesson: 'A client that has seen 16 entries refuses a 12-entry history.',
    run: () => {
      const log = seedLog().slice(0, 12);
      const v = honestView(log, SERVER_KEY, LATER_TS);
      return withSize(runPipeline(v, { file: fileOf(log, 2) }, cleanPin()), v);
    },
  },
  {
    id: 8, title: 'Split view', adversary: 'Malicious infrastructure', hostile: true,
    action: 'Serves two different trees to two clients (planted pin)',
    expectedStage: 7, expectedCode: 'SPLIT_VIEW',
    changes: ['client pin planted from another view of size 16', 'registry serves its own size-16 tree'],
    lesson: 'One log size cannot have two honest roots.',
    run: () => {
      const other = seedLog();
      const fb = releaseBody('club-website', '3.4.1', 'carol', other[13].date);
      other[13] = { ...fb, prev: '', hash: '', signature: signBody(fb, 'carol') } as Entry;
      const planted = signedTreeHead(rebuildChain(other), SERVER_KEY, CLEAN_TS);
      const log = seedLog();
      const v = honestView(log, SERVER_KEY, CLEAN_TS);
      return withSize(runPipeline(v, { file: fileOf(log, 2) }, planted), v);
    },
  },
];

/** the honest baseline: the client pinned 16, the log honestly grew to 17 */
export function honestRun() {
  const log = seedLog();
  const nb = releaseBody('lab-scheduler', '1.4.0', 'alice', '2026-11-19T09:00:00.000Z');
  appendEntry(log, nb, signBody(nb, 'alice'));
  const v = honestView(log, SERVER_KEY, LATER_TS);
  return { result: runPipeline(v, { file: releaseFile('sentinel-agent', '1.0.1') }, cleanPin()), view: v };
}

export const STAGES = [
  { n: 1, name: 'File hash', group: 'The entry', check: 'sha256 of the local file equals the file_hash of a non-revocation entry', code: 'NO_MATCH' },
  { n: 2, name: 'Maintainer signature', group: 'The entry', check: 'Ed25519 signature verifies over canonical bytes rebuilt locally, against the author’s registered key', code: 'BAD_SIGNATURE' },
  { n: 3, name: 'Revocation scan', group: 'The entry', check: 'no revocation entry has target_hash equal to this entry’s hash', code: 'REVOKED' },
  { n: 4, name: 'Inclusion proof', group: 'The registry’s claims', check: 'leaf LH(body) + audit path rebuilds the root in the signed tree head', code: 'NOT_IN_LOG' },
  { n: 5, name: 'Tree head', group: 'The registry’s claims', check: 'served server key equals the pinned key; head signature over {root, size, timestamp} verifies', code: 'BAD_STH' },
  { n: 6, name: 'Load pin', group: 'Memory vs. present', check: 'load the tree head pinned on an earlier visit; on first use, store the current one', code: 'trust on first use' },
  { n: 7, name: 'Consistency', group: 'Memory vs. present', check: 'compare sizes; require an RFC 6962 consistency proof from the pinned root', code: 'LOG_SHRANK · SPLIT_VIEW · LOG_REWRITTEN' },
] as const;
