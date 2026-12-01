# The code, explained

This document walks through the whole registry: what every file does, why it
is written the way it is, and what the data actually looks like as it moves
through the system. The code itself carries only short comments on purpose;
this is the place where everything is spelled out.

Everything shown below (hashes, outputs, proofs) was produced by the real
scripts in this repository, so the numbers here are the numbers you get when
you run it yourself.

---

## 1. The three parts

```
 maintainer (browser)             registry server                 verifier (browser)
 ------------------               ---------------                 ------------------
 publish page: ed25519 keypair    append-only log (json file)     hashes the downloaded file
 hash file + sign entry  ------>  checks signature,          ---> fetches log + proofs
 posts to /api/register           appends, signs tree head        checks signature, revocation,
                                  serves proofs (rfc 6962)        inclusion proof, tree head
                                                                  signature, pinned root,
                                                                  consistency proof
```

- **The registry server** (`server/`) stores signed release entries in an
  append-only log and serves cryptographic proofs about that log. It never
  signs release entries; it only signs the tree head of what it holds.
- **The verifier** (`shared/pipeline.js` running in the browser via `src/`)
  trusts nobody. It re-derives every claim from public data and only says
  "safe" after seven independent checks.
- **The maintainer page** (`register.html` + `src/register.js`) generates or
  imports an Ed25519 keypair in the browser, hashes the release file in the
  page, signs the entry with the private key that never leaves the browser,
  and submits it.

The single most important architectural decision is that `shared/` exists at
all: the canonical serializer, the crypto wrappers, the merkle module and the
verification pipeline are literally the same files imported by the server, the
browser bundle and the test suite. The same function that computed a root on
the server verifies it in the browser, and the same signer the browser uses is
re-checked by the server. There is no second implementation that could drift
out of sync.

## 2. The log entry

One entry of `data/registry.json`, printed as it is stored:

```json
{
  "project": "sentinel-agent",
  "version": "1.0.1",
  "file_hash": "26af994a65a02f9ad00ef2a10785611b07dad71549d41587db7c3a392f59109f",
  "author": "bob",
  "date": "2026-01-09T09:30:00.000Z",
  "prev": "857025fdf25ba6fa857e523d47a867a920440f780f27d110bc26a02dfe2d0522",
  "hash": "c99ebce5a0fc4bdcf0e1888df5fb722eb3421a86866fb6ae68fa1f0746095299",
  "signature": "3facce6fdeb49600ab9fe1188e4c7d808f3356bbbf9f45198f1f3342218efa3d..."
}
```

Three different commitments live in these fields, and keeping them apart in
your head is the key to the whole design:

| field | computed over | computed by | commits to |
| --- | --- | --- | --- |
| `signature` | canonical form of `{project, version, file_hash, author, date}` | the maintainer (ed25519) | the release facts |
| `prev` / `hash` | canonical form of everything except `signature` and `hash` (so including `prev`) | the server at append time | the entry's position in the chain |
| the merkle leaf | canonical form of everything except `signature` and `hash`, prefixed with `0x00` | the server when it builds the tree | the full chained entry |

Why does the signature not cover `prev`? Because the maintainer cannot know
the chain tip before submitting, and forcing it to fetch the log first would
create a race. The signature covers the release facts; the chain and the tree
then commit to the full entry including its position. If the server lies about
position, the inclusion proof (stage 4) catches it; if it rewrites content,
the signature (stage 2) and the consistency proof (stage 7) catch it.

A revocation entry is an ordinary entry with more fields: `revoke: true`,
`target_hash` (the hash of the entry being revoked) and `reason`. Revocation
is append-only too: history is never edited, only added to.

## 3. shared/canonical.js

The canonical serializer turns any json-ish value into one deterministic
string: object keys sorted, no whitespace, recursion all the way down.

```js
export function canonicalize(value) {
  ...
  if (t === 'object') {
    const keys = Object.keys(value).sort();
    const parts = keys.map((k) => JSON.stringify(k) + ':' + canonicalize(value[k]));
    return '{' + parts.join(',') + '}';
  }
  ...
}
```

The problem it solves: the same object can be written in many ways, and a
signature over the raw bytes would then depend on how the sender happened to
serialize it. Example, straight from the code:

```
input (as the maintainer wrote it):
 { "version": "1.0.0", "project": "sentinel-agent", ... }
canonical:
 {"author":"alice","date":"2026-01-06T09:30:00.000Z","file_hash":"2239399926cb...","project":"sentinel-agent","version":"1.0.0"}
same object, keys shuffled, canonical:
 {"author":"alice","date":"2026-01-06T09:30:00.000Z","file_hash":"2239399926cb...","project":"sentinel-agent","version":"1.0.0"}
identical: true
```

Without this, a server could (maliciously or accidentally) reorder keys
between signing and verification and make every signature "not match". It is
also an attack surface: an attacker able to reorder keys can sometimes make a
verifier check a signature against a different message. Sorting kills both
problems. Arrays deliberately keep their order (`[1,2]` and `[2,1]` are
different values), and `undefined`, functions and symbols are rejected rather
than silently coerced.

## 4. shared/crypto.js

Two primitives, wrapped once:

- **sha256** via `@noble/hashes`, taking a string or bytes, returning hex.
  Tested against the FIPS 180-4 examples (`sha256("")` =
  `e3b0c442...b7852b855`).
- **ed25519** via `@noble/ed25519`. The library works identically in node and
  the browser, which is exactly why it was chosen over node's built-in
  `crypto.sign` (server-only) and over WebCrypto (ed25519 support in browsers
  is still uneven). noble-ed25519 v3 asks for the hash function to be
  injected, hence the single line `ed.hashes.sha512 = sha512`.

The correctness proof is not self-consistency, it is the RFC 8032 test
vectors. Three vectors from the RFC (section 7.1) are quoted verbatim in
`tests/crypto.test.js`; one of them:

```
secret key  9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60
public key  d75a980182b10ab7d54bfed3cb96f6d06a5b43437f2692056ec3ddb3c79709c8
message     (empty)
signature   e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b
```

`signBytes` on the secret key from the vector reproduces that exact
signature. That is a claim that can be checked against the standard, not just
against itself. The wrapper `signEntry` / `verifyEntrySignature` canonicalizes
the entry, strips `signature`, `hash` and `prev`, and signs the rest, as
explained in section 2.

## 5. shared/merkle.js

This file follows RFC 6962 (Certificate Transparency) exactly; nothing in the
construction was invented here. Three rules:

- **leaf hash**: `sha256(0x00 || data)`
- **interior node**: `sha256(0x01 || left || right)`
- **empty tree**: `sha256()`, i.e. `e3b0c442...b7852b855`

### The prefixes

The `0x00` and `0x01` prefixes give second preimage resistance. Without them,
a 64-byte string could be interpreted both as a leaf ("this data is in the
log") and as an interior node ("the two subtrees with these roots exist"),
and one forged proof type could be replayed as the other. RFC 6962 mandates
the prefixes for exactly this reason.

### Promotion, not duplication

For `n > 1`, with `k` the largest power of two strictly smaller than `n`:

```
MTH(D[n]) = sha256(0x01 || MTH(D[0:k]) || MTH(D[k:n]))
```

The odd leaf is carried up unchanged, not paired with a copy of itself.
Bitcoin duplicated the last leaf on odd levels, which produced the
CVE-2012-2459 collision (two different logs with the same root). RFC 6962's
promotion scheme avoids that class of bug entirely, which is why the choice
is worth stating explicitly.

### A real seven leaf tree

`node scripts/merkle_example.js` prints the same shape as the example in the
RFC, with real hashes:

```
        root = H(g,i)
       /            \
      g = H(a,b)     i = H(c,d6)
     /    \          |      \
 a=H(d0,d1) b=H(d2,d3)  c=H(d4,d5)  d6
```

Real values from the run:

```
d0: 5afa38f8e5adae424e294e0eded5dd9ab0f07001ab527462f92ec785cbb4ea9a
d1: 9aa23220b7d50ee25df201d51ea13c9c500cfcf58d51d1127d73d3ff1b7d41b4
...
g = H(a,b) = 1476930fb88c8b9377dd3a7a88a0d9760dd5e053167aa153bca48a0a41c98d79
i = H(c,d6) = a7c3b327bf640d15d88ef3715da75c235214db1cfb23cffd64507eda880eef45
root = H(g,i) = ecbb510163c560b8850bb587e3041b2a5125e08e34ebcb9e74569d7a5becaa48
```

The RFC says the audit path for d0 has shape `[b, h, l]` (its symbolic names)
and the consistency proof from 3 to 7 leaves is four nodes, from 4 to 7 is
one node. The run above matches: the proof for d0 is `[d1, H(d2,d3), H(c,d6)]`
(three nodes), `PROOF(3, D7)` is four nodes, `PROOF(4, D7)` is one node. The
structure test in `tests/merkle.test.js` pins these shapes so a refactor that
breaks the RFC shape fails immediately.

### Proof verification

Generation follows RFC 6962 section 2.1.1 / 2.1.2. Verification follows the
explicit algorithms from RFC 9162 (sections 2.1.3.2 and 2.1.4.2, which
obsoleted 6962 without changing the proof format). Both verifiers walk the
path while tracking two indices (`fn`, `sn`) whose low bits decide, at each
level, whether the path node goes on the left or the right of the running
hash. The consistency verifier does this twice in parallel: once
reconstructing the old root (the tamper check) and once building the new root.

Two special cases worth calling out:

- `m === n`: the proof must be empty and the roots must be equal.
- `m === 0`: the empty tree is consistent with everything; the proof is just
  the new root, and the old root must be the hash of the empty string.

### Why the tests are the real spec

`tests/merkle.test.js` does not sample. It checks every inclusion proof for
every leaf of every tree size from 1 to 32 (528 combinations), every
consistency proof for every pair `0 <= m < n <= 32` (527 combinations), then
attacks its own proofs: every single tampered path node must fail
verification, a leaf hash substituted into a path must fail (this is the
prefix test), and a tree with one rewritten leaf must fail the consistency
check from the original root. Proof sizes are checked against the RFC's
`ceil(log2(n)) + 1` bound. If the exhaustive suite is green, the module is
correct in the sense that matters: it accepts exactly the proofs it generates
and rejects everything perturbed.

## 6. server/storage.js

The storage layer is deliberately tiny:

- `loadLog()` reads and parses `data/registry.json`, creating an empty file
  if missing, and refusing to silently swallow a corrupt file.
- `appendEntry(entry)` is the only mutation in the entire codebase. It sets
  `prev` (the previous entry's `hash`, or 64 zeros for the genesis entry),
  computes `hash`, pushes, and rewrites the file.
- `saveLogPublic(log)` exists for the demo scripts only, which simulate an
  attacker editing the file directly.

There is no `updateEntry`, no `deleteEntry`, no `splice`. That absence is the
append-only property: when someone asks "how do you guarantee entries are
never deleted?", the honest answer is that the code has no way to express it.
The database is a json file and the only writer function appends.

`rebuildChain(log)` recomputes `prev`/`hash` down the chain. It is not used
by the server; it is what the attack demo uses to simulate a *thorough*
attacker who rewrites an old entry and rehashes everything after it, so that
the log stays internally consistent and only the pinned root catches the lie.

Another deliberate choice: the server keeps nothing in memory. Every request
re-reads the file. For a class project that is the correct trade, because it
is exactly what makes the attack demo work against a *running* server: the
demo edits the file and the very next request serves the tampered state, the
way a compromised server would.

## 7. server/users.js and server/auth.js

Passwords are hashed with node's built-in `scrypt` (salt stored alongside,
`timingSafeEqual` for comparison). Nothing resembling a plaintext password is
ever written; `data/users.json` holds `username`, `role`, `passwordHash` and,
for maintainers, the ed25519 `publicKey` the server uses to verify entries
independently.

Sessions use `cookie-session` with the flags that matter:

```js
httpOnly: true,        // javascript cannot read the cookie at all
sameSite: 'lax',       // sent on normal navigation, not on cross-site posts
secure: NODE_ENV === 'production',  // https only in production
maxAge: 24h,
```

The cookie contains an opaque session id; the user record lives server side.
This is why the cookie can be safely protected with httpOnly: nothing of value
is in it to steal. The two middleware are `requireAuth` (401 without a
session) and `requireRole('maintainer', 'admin')` (403 with the wrong role).
Every write route is wrapped in `requireRole`; every read route is public,
because proofs are only useful if anyone can get them.

## 8. server/sth.js — the signed tree head

The STH is `{ size, root, timestamp }` plus an ed25519 signature by the
server key over the canonical form of exactly those three fields:

```json
{"size":16,"root":"bd77a61091824159215325c6a22c2a5e21cc68ad7c33bc4d98ecd5167aed6efc","timestamp":1795432570801,"signature":"4b8098453b4979d816..."}
```

It is computed fresh on every request (no caching, fine at this scale). The
server key pair is generated once at seed time and lives in `data/keys/`;
the public key is printed at startup and is pinned in `shared/config.js`,
which is what the client verifies against. The signature makes the server
own its current state ("this is what my log looks like now"), but it is not
a promise of honesty: the server could perfectly well sign a tampered tree.
That is precisely why the verifier still demands a consistency proof from its
own pinned root, signature or no signature.

## 9. server/routes.js

Public reads: `/api/sth`, `/api/log`, `/api/log/:project`,
`/api/proof/inclusion/:index`, `/api/proof/consistency?from=X&to=Y`,
`/api/maintainer/:username/pubkey`, `/api/server/pubkey`,
`/api/files/:name` (the demo release files). Auth: `/api/login`,
`/api/logout`, `/api/me`. Writes: `/api/register`, `/api/revoke` (maintainer
or admin), `/api/promote` (admin only).

`POST /api/register` performs three checks before appending, and they are the
heart of the "witness, not authority" design:

1. the authenticated session user must equal `entry.author` (you cannot
   publish as someone else);
2. the server fetches the author's stored public key and verifies the
   signature itself — the client's claim that the signature is valid is
   never trusted;
3. the same project + version pair must not already exist (409 otherwise).

`POST /api/revoke` finds the target entry by hash, allows the author or an
admin, verifies the revoker's signature over the revocation body, and appends
a normal entry with `revoke: true`. Revocations are visible forever, which is
itself a design property: you cannot quietly un-revoke something.

## 10. shared/pipeline.js — the seven stages

This module is the product. `verifyFile(bytes, api, pinStore)` runs:

| stage | check | failure code |
| --- | --- | --- |
| 1 | sha256 of the local file matches an entry in the fetched log | `NO_MATCH` |
| 2 | ed25519 signature of the matched entry verifies against the maintainer's stored public key | `BAD_SIGNATURE` |
| 3 | no revocation entry targets this entry | `REVOKED` |
| 4 | rfc 6962 inclusion proof of the entry reconstructs the signed tree head root | `NOT_IN_LOG` |
| 5 | the tree head is signed by the pinned server public key, and the served key matches the pinned one | `BAD_STH` |
| 6 | load the pinned tree head, or save it on first use | (informational) |
| 7 | the current log extends the pinned one | `LOG_SHRANK` / `SPLIT_VIEW` / `LOG_REWRITTEN` |

Stage 7 has three distinct failure modes, and the distinction matters:

- pinned size **greater** than current size: the log rolled back
  (`LOG_SHRANK`). No proof is even requested; sizes are facts.
- same size, **different** root: two versions of history exist at one size
  (`SPLIT_VIEW`). Impossible in a consistent append-only log.
- pinned size **smaller** than current size: the log grew, which is normal,
  but the client demands a consistency proof that reconstructs its own old
  root from the proof components. If the reconstruction does not match the
  pinned root, the growth rides on top of a rewritten log
  (`LOG_REWRITTEN`).

The stages are ordered so that cheap local checks fail fast (hash, signature,
revocation) before any proof traffic, but the order is also semantic: the
pipeline verifies the entry *in isolation* (stages 2 to 4) before it verifies
the *history* (stages 5 to 7). A perfectly valid entry sitting in a rewritten
log still fails stage 7, which is the entire point.

The `pinStore` is an injected object with `get/set/clear`. The browser passes
a localStorage adapter (`src/pin.js`) and the tests pass an in-memory one.
Same pipeline, two storage media, and each medium gets the storage that
fits its threat model (section 11).

`verifyEntry(entry, index, ...)` is the same pipeline minus stage 1, used by
the history page where the entry is already known client-side.

## 11. The client pages

Five plain html pages, one shared stylesheet, no framework, bundled by vite.

- **index.html** (the verify page): a drop zone, the seven stage rows that
  light up as each stage completes, a verdict panel (`SAFE TO USE` /
  `DO NOT USE`), and the pinned-root panel with a reset button. The point of
  the design is that the security model is visible: seven rows, seven
  independent checks, one red row explains exactly which defense caught the
  problem.
- **history.html**: every entry as a row with its status (active / revoked /
  revocation). Clicking opens the full entry, the inclusion proof the server
  hands out right now, a download link for the release file, and a button
  that runs stages 2 to 5 on that entry.
- **login.html**: form posts to `/api/login`; the cookie is httpOnly.
- **signup.html**: form posts to `/api/signup`; new accounts are maintainers
  and the password is scrypt-hashed server side. The first account on a
  fresh registry becomes the admin.
- **register.html** (the publish page): everything a maintainer needs, in
  the browser. Three working sections: the key card (generate a keypair or
  import a key file; the private half is kept in localStorage under the
  username, the public half is registered at `/api/keys`, and the page
  compares the local public key against the registered one and warns on a
  mismatch), the publish card (drop a file — it is hashed with sha256 in
  the page, the entry is signed with Ed25519 in the page, and `/api/register`
  re-verifies everything server side before appending), and the revoke card
  (a dropdown of your active releases, a reason field, the same signing,
  `/api/revoke`). A filename like `meshrelay-1.1.0.zip` prefills the project
  and version fields.

The storage question comes up here, now with three items at three levels:
why is the session cookie httpOnly, while the private key and the STH pin
sit in plain localStorage? Because they have different threat models. The
cookie is a *secret*; tampering is not the concern, theft is, so javascript
must not be able to read it. The pin is *public data*; theft is meaningless,
tampering is the concern, and tampering backfires: a forged pin is just an
older or foreign root, and every future consistency check is then stricter,
not weaker. An attacker who edits your pin can only cause false alarms,
never false acceptances. The private key is a secret that javascript can
read — that is the honest cost of the everything-in-the-browser design, and
it is why the page never displays it, never sends it anywhere, and offers a
one-click removal. The wire only ever carries public keys and signatures. A
production deployment would move signing behind an HSM or an offline
signer; this project chooses browser signing so the whole workflow needs no
terminal, and states the tradeoff instead of hiding it.

## 12. The publish flow, end to end

The publish page does four things, all visible in `src/register.js`:

1. **Key setup.** "Generate a keypair" calls `generateKeypair()` from
   `shared/crypto.js` — 32 random bytes of private key, Ed25519 derives the
   public half. The private key is stored under
   `registry-privkey:<username>` in localStorage, and
   `publicKeyFromPrivate()` recomputes the public half so the page can show
   a fingerprint and detect a mismatch with the key the server holds.
   "Import key file" reads a text file containing the 64 hex chars of a
   private key instead.
2. **Hashing.** The dropped file is read as an `ArrayBuffer` and hashed with
   the same `sha256Hex` the verifier will use later, so the hash in the
   entry is the hash any client will recompute from the download.
3. **Signing.** The entry `{ project, version, file_hash, author, date }` is
   signed with `signEntry`, which canonicalizes it first — the exact same
   bytes the server will re-canonicalize when it re-verifies. A different
   key order in transit cannot change the message being verified.
4. **Submission.** `POST /api/register` carries the entry and the signature;
   the server checks the session user matches the author, re-verifies the
   signature against the stored public key, rejects a duplicate
   project + version, and only then appends. The revocation card posts to
   `/api/revoke` with the same shape plus `revoke: true` and `target_hash`,
   signed the same way, and the verify page picks it up at stage 3.

The npm script `npm run e2e` is the same flow as a headless client: it boots
a scratch registry on port 3999, signs up a user, registers a key, publishes
a release, checks the pipeline verdict (`OK`), revokes it, and checks the
verdict again (`REVOKED`) — 12 assertions. It exists to prove the server
protocol works for any client that hashes and signs itself, not just this
particular page.

## 13. The attack demo

`npm run demo` runs eight attacks in order of sophistication. Each one
re-seeds a clean registry, pins the clean tree head like a returning client,
applies the attack, runs the real pipeline, and prints the failure code it
must produce. The actual output of a run:

```
attack 1  tampered download                      NO_MATCH       CAUGHT
attack 2  forged entry, original signature kept  BAD_SIGNATURE  CAUGHT
attack 3  revoked release                        REVOKED        CAUGHT
attack 4  entry removed from the log             NOT_IN_LOG     CAUGHT
attack 5  server re-keys itself and forges the tree head  BAD_STH  CAUGHT
attack 6  log rewrite, fully re-signed           LOG_REWRITTEN  CAUGHT
attack 7  log rolled back                        LOG_SHRANK     CAUGHT
attack 8  split view                             SPLIT_VIEW     CAUGHT
all 8 attacks caught, 0 missed
```

What each attack actually does to state, and why the listed stage fires:

1. **Tampered download** — one byte of a release file is flipped. The file
   hash no longer matches any entry: stage 1.
2. **Forged entry** — the version field of entry 1 is edited in
   `registry.json`, original signature untouched. The file hash still
   matches, but the signature no longer covers the entry as stored: stage 2.
3. **Revoked release** — bob revokes his own release through the real
   `/api/revoke` endpoint (login, signature, the works). The revocation is an
   appended entry; stage 3 finds it and reports the reason.
4. **Entry removed** — entry 3 is deleted from the file. The client still
   knows the entry from the history page; the inclusion proof at the old
   index now covers a different leaf: stage 4. (When the *file* is verified
   instead, the removal surfaces as `NO_MATCH`; when another entry is
   verified with a pin present, it surfaces as `LOG_SHRANK`. All three
   outcomes are catch, the code just differs by which fact fails first.)
5. **Server re-keys** — the server key pair on disk is replaced with an
   attacker key; the tree head now carries a valid signature for the wrong
   key. The pinned public key in the client config no longer matches: stage 5.
6. **Log rewrite** — entry 12's file_hash is replaced, the whole hash chain
   and the merkle tree are recomputed (`rebuildChain`), and one legitimate
   entry is appended so the log grew from 16 to 17. The server signature is
   genuine, the tree is internally consistent, every per-entry check of an
   untouched entry passes, and stage 7 still fails: the consistency proof
   from the pinned root of size 16 cannot reconstruct that root from the
   tampered tree. This is the attack the whole project exists to catch.
7. **Rollback** — the log is truncated to 14 entries to hide recent
   releases. The pinned size is 16; sizes are compared before any proof: stage 7, `LOG_SHRANK`.
8. **Split view** — a fake tree head at the same size is planted in the
   client's pin, simulating a second view served to another client. Same
   size, different root: stage 7, `SPLIT_VIEW`.

## 14. The tests

`npm test` runs 56 tests across four files:

- `tests/canonical.test.js` (8): order independence, nesting, arrays,
  encoding, rejection of junk types.
- `tests/crypto.test.js` (16): the three RFC 8032 vectors (sign, verify,
  tamper, each), FIPS sha256 vectors, keypair round trip, cross-key and
  bit-flip rejections, canonical-order independence of entry signatures.
- `tests/merkle.test.js` (17): the exhaustive suites (528 inclusion
  combinations, 527 consistency combinations), RFC example shapes, odd-size
  behavior, per-node tamper rejection, leaf-vs-node domain separation,
  malformed proof rejection, proof size bounds.
- `tests/verify.test.js` (18): the full pipeline against a live server, one
  test per failure code, plus the server-side register/revoke rules (401 /
  403 / 400 / 409 paths) and login behavior.

The integration file boots the real express app on an ephemeral port with a
scratch data directory and its own keys, so tests never touch `data/`.

## 15. What is still not defended

Honesty here is part of the design:

- **Maintainer key compromise.** A stolen maintainer key can sign a perfectly
  valid malicious entry. Defending needs key transparency (a log of keys
  themselves); out of scope here.
- **First use (TOFU).** A client that has never pinned anything has no
  anchor; it trusts its first view. Everyone has this problem; gossip between
  clients is the known long-term fix.
- **Server key compromise without a pin.** Clients with a pin detect the
  re-key (stage 5). A brand new client has nothing to compare against.
- **Availability.** If the registry is down, verification fails rather than
  degrades. A production client would cache its last tree head and proofs.
