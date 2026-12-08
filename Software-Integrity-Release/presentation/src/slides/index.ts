import type { ComponentType } from 'react';
import Opening from './S01Opening';
import Problem from './S02Problem';
import Idea from './S03Idea';
import Architecture from './S04Architecture';
import Crypto from './S05Crypto';
import Merkle from './S06Merkle';
import Publish from './S07Publish';
import Pipeline from './S08Pipeline';
import Attacks from './S09Attacks';
import Chain from './S10Chain';
import Contract from './S11Contract';
import Evaluation from './S12Evaluation';
import Limits from './S13Limits';
import Conclusion from './S14Conclusion';

export interface SlideDef {
  id: string;
  title: string;
  Component: ComponentType;
  notes: string[];
  source?: string;
}

export const slides: SlideDef[] = [
  { id: 'opening', title: 'Software Release Integrity Registry', Component: Opening, source: 'Report title & abstract',
    notes: [
      'One sentence: an append-only release registry whose answers a client can check, rather than trust.',
      'The tree in the background is a real RFC 6962 tree over 16 illustrative entries; the lime path is an inclusion path.',
      'Keys: ← → to navigate, G for all slides, N for notes, F for fullscreen.',
    ] },
  { id: 'problem', title: 'The problem', Component: Problem, source: 'Assignment brief; Report §1; Guide ch. 1',
    notes: [
      'Click 1 → 4. At step 4 the user’s check passes and the file is malicious.',
      'The hashes are real SHA-256 values computed in the browser.',
      'Point: the checksum and the file share a single point of compromise — exactly what the assignment asks us to break.',
    ] },
  { id: 'idea', title: 'The core idea', Component: Idea, source: 'Report §1, §2.1; Guide ch. 1',
    notes: [
      'Phase 1: separate the record from the download. Phase 2: but the registry is just another server.',
      'Phase 3: design premise — the registry may lie; the lie must be detectable. Same family as Certificate Transparency.',
      'Three properties: append-only, publicly verifiable, tamper-evident not tamper-proof.',
    ] },
  { id: 'architecture', title: 'System architecture', Component: Architecture, source: 'Report Table 2, §4.3–4.4; Guide ch. 5, Fig. 2',
    notes: [
      'Click components. Red tags are secrets; everything else on the wire is public.',
      'The private key never leaves the maintainer’s browser; the server only signs tree heads.',
      'The server key is pinned out of band in the client config — the client doesn’t ask the server who the server is.',
    ] },
  { id: 'crypto', title: 'Cryptographic foundations', Component: Crypto, source: 'Report §3; Guide ch. 2',
    notes: [
      'SHA-256: click “Flip one bit” — about half the hex digits change. You can also drop any file to hash it locally.',
      'Ed25519: edit the version — the signature fails with BAD_SIGNATURE. The project uses @noble/ed25519 everywhere, checked against RFC 8032 vectors.',
      'Canonical JSON: two key orders give different bytes; canonicalisation gives one byte string.',
    ] },
  { id: 'merkle', title: 'Merkle tree', Component: Merkle, source: 'Report §4.2, Fig. 1; Guide ch. 4; RFC 6962',
    notes: [
      'Start at 5 entries (the report’s Figure 1): L4 is promoted, not duplicated — duplication is CVE-2012-2459.',
      'Click a leaf: the filled nodes are the inclusion proof. Tamper: the whole path and the root change → NOT_IN_LOG.',
      'Switch to consistency: move the pinned size; tamper with e0 → LOG_REWRITTEN. This is the stage-7 check.',
    ] },
  { id: 'publish', title: 'Publishing & revocation', Component: Publish, source: 'Report §4.4; Guide ch. 6–7',
    notes: [
      'Six steps; the first four happen in the browser. The file itself is never uploaded.',
      'Try the presets: impersonation → 403, body altered after signing → 400, duplicate version → 409.',
      'Revocation is a new signed entry with revoke: true and target_hash. Nothing is ever deleted.',
    ] },
  { id: 'pipeline', title: 'Seven-stage verification', Component: Pipeline, source: 'Report §5, Fig. 2; Guide ch. 8',
    notes: [
      'Step through the honest case: client pinned 16, registry grew to 17.',
      'Stages 1–3 check the entry, 4–5 the registry’s claims, 6–7 compare memory with the present.',
      'The pin advances only on acceptance, never on a failure.',
    ] },
  { id: 'attacks', title: 'Threat model & attacks', Component: Attacks, source: 'Report §2.1, §6, Table 3; Guide ch. 9',
    notes: [
      'Start with scenario 6, the strongest: full rewrite, re-signed with the genuine key, log grows 16 → 17 — still LOG_REWRITTEN.',
      'Scenario 3 is not an attack: it shows a legitimate revocation is reported as clearly as an intrusion.',
      'These verdicts are re-computed live by this deck’s re-implementation; the project’s own demo is npm run demo.',
    ] },
  { id: 'chain', title: 'Why a blockchain', Component: Chain, source: 'Complete Guide ch. 13, 14 (Table 7), 16; Report §7',
    notes: [
      'Why a chain: write-once history among parties who do not trust each other. A centralised DB can be rewritten by its operator.',
      'Say the counter-case out loud: a team that already trusts its build server would be fine with a signed database.',
      'Platform: Solidity 0.8.24 on Hardhat’s local network, chain 31337 — no public mainnet, no token. Consensus: a single local node mines every transaction; we do not claim multi-party consensus.',
      'Two layers, same invariants, neither trusts the other.',
    ] },
  { id: 'contract', title: 'The smart contract, live', Component: Contract, source: 'Complete Guide §13.2–13.3, Table 6, §15.2',
    notes: [
      'Call publish as the stranger → NotMaintainer() reverts in the EVM. Then as alice → mined, entryCount grows.',
      'Publish the same version again → DuplicateRelease. bytes32(0) → ZeroHash. Revoke twice → AlreadyRevoked.',
      'verifyDownload with a flipped byte → (ok: false). After a revoke → (ok: false, revoked: true). The publish entry is never mutated.',
      'This is a teaching model of the contract; the real one runs in contract.html with ethers.js v6 and MetaMask, and is covered by 19 Hardhat tests.',
    ] },
  { id: 'evaluation', title: 'Evaluation', Component: Evaluation, source: 'Report §4.2, §6; Complete Guide ch. 4, 9, 13.5, 14',
    notes: [
      'All numbers come from the report and guide: 56 off-chain unit tests, 12 end-to-end checks, 19 Hardhat contract tests, 528 inclusion cases.',
      'Be explicit about what is not shown: no benchmarks, informal security argument, single operator, single-node chain.',
    ] },
  { id: 'limits', title: 'Limitations', Component: Limits, source: 'Report §6.3, §7; Complete Guide ch. 10–11, 13',
    notes: [
      'Inside the guarantee: a compromised registry without maintainer keys can only append.',
      'Outside: trust on first use, stolen maintainer keys (also a stolen maintainer account on chain), re-keyed server vs new clients, availability.',
      'Every remedy is future work — none is implemented.',
    ] },
  { id: 'conclusion', title: 'Conclusion', Component: Conclusion, source: 'Report §8; Complete Guide ch. 16',
    notes: [
      'Close on the premise: the registry may lie; now the lie leaves evidence — and the hash it published cannot be changed on chain.',
      'Most important limit: trust on first use. Next steps: gossip, key transparency, cached heads.',
    ] },
];
