# software-registry

A software release integrity registry: maintainers sign releases, the
registry stores them in an RFC 6962 append-only Merkle log, and verifiers
trust nobody — not the download server, not the registry, not even the
registry's own claim about its current state.

made by KAIZRA YACINE , SOUHAIB DJENANE , TALEB WASSIM

A detailed, code-level companion document lives in
[docs/EXPLAINED.md](docs/EXPLAINED.md); every hash and every output below was
produced by the code in this repository.

## 1. The problem

If the hash and the file live on the same server, an attacker who compromises
that server can replace both. An independent registry breaks that single
point of compromise — but only if the verifier does not have to trust the
registry either, because the registry itself is just another server that can
be compromised, rolled back, or made to lie quietly. This project therefore
verifies six independent facts locally before saying "safe", and it treats
the registry's signed tree head not as an answer but as a claim to be
checked against a root the client remembered itself.

## 2. The threat model

Eight attacks are implemented, in order of increasing sophistication, in
`scripts/demo_attack.js`. Each one is caught by a different layer.

| # | adversary | attack | defense | result |
| --- | --- | --- | --- | --- |
| 1 | mirror / download server | flip a byte in the release file | stage 1: local sha256 match | `NO_MATCH` |
| 2 | registry + attacker without keys | edit an entry, keep the original signature | stage 2: maintainer signature over the canonical entry | `BAD_SIGNATURE` |
| 3 | maintainer or admin (legitimate) | revoke a compromised release | stage 3: revocation entries, reason reported | `REVOKED` |
| 4 | compromised server | remove an entry from the log | stage 4: RFC 6962 inclusion proof | `NOT_IN_LOG` |
| 5 | compromised server | replace the server key and forge the tree head | stage 5: tree head checked against the pinned server public key | `BAD_STH` |
| 6 | fully compromised server, no keys | rewrite an old entry, rehash the chain and tree, re-sign, keep appending | stage 7: consistency proof from the client's pinned root | `LOG_REWRITTEN` |
| 7 | compromised server | truncate the log to hide recent releases | stage 7: pinned size | `LOG_SHRANK` |
| 8 | malicious infrastructure | serve two different trees to two clients | stage 7: pinned root at a given size | `SPLIT_VIEW` |

## 3. Design decisions

**RFC 6962 promotion, not Bitcoin duplication.** When a subtree has an odd
number of leaves, the odd leaf is carried up a level unchanged (promotion),
instead of being paired with a copy of itself (duplication). Bitcoin's
duplication allows two different logs to produce the same root — CVE-2012-2459
— and the same trick enables split-view games in a transparency log. RFC
6962's promotion makes the tree shape a pure function of the leaf count, so
there is exactly one valid root per history. Everything in `shared/merkle.js`
follows the RFC: leaf `sha256(0x00 || data)`, node `sha256(0x01 || l || r)`,
and the exact recursion for audit paths and consistency proofs, verified
exhaustively in the tests.

**The `0x00` / `0x01` prefixes.** Leaves and interior nodes hash with
different one-byte prefixes, so a leaf hash can never be replayed as an
interior node or vice versa. This is the second preimage resistance that RFC
6962 mandates; without it one forged proof type could be transmuted into the
other. The test suite proves the property by substituting leaf hashes into
audit paths and asserting rejection.

**Canonical JSON.** Every signature is computed over a canonical
serialization: keys sorted, no whitespace. Otherwise the same logical object
can serialize differently depending on key insertion order, and a signature
checked against a reordered copy fails or — worse — verifies a different
message. `shared/canonical.js` is the single function both sides use, so the
bytes signed and the bytes verified are the same bytes by construction.

**httpOnly cookie for the session, localStorage for the pin and the key.**
The session cookie holds an opaque id, is `httpOnly`, `sameSite: lax`,
`secure` in production, and expires in 24 h; it is a secret, so javascript
cannot read it, and an xss cannot steal a session. The pinned tree head is
public data; theft is meaningless and tampering backfires — a forged pin is
just a foreign or older root, and every later consistency check becomes
stricter, never weaker. Two storage media, opposite threat models, opposite
treatments.

**Everything runs in the browser, including the signing.** The maintainer
generates or imports an Ed25519 keypair on the publish page; the private half
stays in that browser (localStorage, never sent anywhere) and only the public
half is registered with the server. Hashing and signing happen in the page
with the same `shared/` code the server and the tests use, so a signature the
browser produces is exactly the signature the server re-verifies. The
tradeoff is stated honestly: a production deployment would keep the private
key in an HSM or an offline signer; this project trades that hardening for a
workflow that needs no terminal, which is acceptable because the key never
crosses the network — the wire only ever carries public keys and signatures.

**The server is a witness, not an authority.** Release entries are signed by
maintainers; the server independently verifies each signature against the
stored public key before appending (and rejects a forged one with 400). The
server signs only the tree head of what it actually holds. The client treats
that signature as identification, not as permission: even a validly signed
tree head must still be bridged to the client's own pinned root by a
consistency proof before history is accepted.

## 4. What is NOT defended

- **Maintainer key compromise.** A leaked maintainer private key can sign a
  malicious entry that verifies cleanly. In this build the private key lives
  in the maintainer's browser storage, so it inherits the browser's own
  threat model (a compromised machine compromises the key). The known
  defense is hardware-backed keys plus key transparency (a public log of
  keys and rotations); out of scope here.
- **First use (TOFU).** A client that has never pinned anything trusts its
  first view by construction. Multi-client gossip is the real fix; noted as
  future work.
- **Server key compromise against new clients.** Pinned clients reject a
  re-keyed server (stage 5). A client with no pin has nothing to compare
  against and accepts the first forged tree head it sees.
- **Availability.** If the registry is down, verification fails outright. A
  production client would cache its last tree head and proofs locally.

## 5. Quickstart

```
npm install
npm run seed      # builds data/: registry, users, keys, demo release files
npm run dev       # express on :3000 (api) + vite on :5173 (client)
```

Demo accounts: `admin / admin123`, `alice / alice123`, `bob / bob123`
(demo only; passwords are scrypt-hashed server side).

Then open `http://localhost:5173` (dev) — or run `npm run build && npm start`
to serve the built client and the api together on `http://localhost:3000`:

- the verify page: drop `data/files/sentinel-agent-1.0.0.zip`, watch seven
  green checks and the verdict;
- the history page: inspect any entry, its inclusion proof, re-verify it;
- the publish page: log in (or create an account), generate a maintainer key,
  drop a file, sign and publish — then revoke it and watch stage 3 catch it;
- the attack demo: `npm run demo` — all eight attacks must print CAUGHT;
- the clean path: `npm run demo:happy`;
- the browser flow against a scratch registry: `npm run e2e` — signup, key
  registration, publish, revocation and the pipeline verdicts, 12 checks.

Creating an account from the browser (`signup.html`) makes you a maintainer:
the password is scrypt-hashed server side, and the first account on a fresh
registry becomes the admin.

## 6. Test results

```
$ npm test
ℹ tests 56
ℹ suites 0
ℹ pass 56
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1072.495489
```

The merkle suite is exhaustive, not sampled: every inclusion proof for every
leaf of every tree size 1 to 32 (528 combinations) and every consistency
proof for every pair `0 <= m < n <= 32` (527 combinations) is generated and
verified, then attacked — every single tampered proof node must be rejected,
a leaf hash substituted into a path must be rejected (the `0x00`/`0x01`
domain separation), and a tree with one rewritten leaf must fail the
consistency check from the original root. Ed25519 is checked against the
RFC 8032 test vectors, not against itself.

## 7. Five minute demo script

1. **Setup (30 s).** `npm run seed`, `npm run demo:happy`. Point out the
   three runs: a fresh client gets its pin on first use, a returning client
   reuses it, and after one more release is appended the consistency proof
   bridges the pinned root to the new one. That is the normal life of the
   system.

2. **The verify page (60 s).** Open the browser, download a seeded release
   from the history page, drop it on the verify page. Seven stages, seven
   green rows, `SAFE TO USE`. Mention what is NOT uploaded: nothing — the
   hash and all checks run in the page against public registry data.

3. **The publish page (60 s).** Log in as `alice`, open the publish page:
   generate her keypair in the browser, drop a file, sign and publish. The
   entry appears in the history with its index and hash. Then revoke it with
   a reason and re-verify the same file: stage 3 now returns `REVOKED`.
   Nothing left the browser except the public key and the signatures.

4. **Run the attacks (2 min).** `npm run demo`. Walk the eight results in
   order and name the defense each one tripped: file hash, maintainer
   signature, revocation, inclusion proof, pinned server key, consistency
   proof, pinned size, pinned root. Eight attacks, eight different codes,
   eight CAUGHT lines.

5. **Slow down on attack 6 (60 s).** The rewriter edits an old entry,
   recomputes the whole hash chain, rebuilds the tree and lets the server
   re-sign. Every per-entry check of an untouched release passes — and the
   verdict is still `LOG_REWRITTEN`, because the consistency proof from the
   root this client pinned earlier cannot reconstruct that root from the new
   tree. This is the case the consistency proof exists to catch: the server
   is fully self-consistent and still loses.

6. **Close (30 s).** What is not defended: stolen maintainer keys, first-use
   trust, availability — and the fix for each (key transparency, gossip,
   caching) is the next project.
