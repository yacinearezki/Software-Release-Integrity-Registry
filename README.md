# software-registry

A software release integrity registry: maintainers sign releases, the
registry stores them in an RFC 6962 append-only Merkle log, and verifiers
trust nobody — not the download server, not the registry, not even the
registry's own claim about its current state.

made by KAIZRA YACINE , SOUHAIB DJENANE , TALEB WASSIM



## 1. The problem

If the hash and the file live on the same server, an attacker who compromises
that server can replace both. An independent registry breaks that single
point of compromise — but only if the verifier does not have to trust the
registry either, because the registry itself is just another server that can
be compromised, rolled back, or made to lie quietly. The project therefore
checks every fact locally before saying "safe", and treats the registry's
signed tree head not as an answer but as a claim to be checked against a
root the client remembered itself.

## 2. How it works

Two independent layers enforce the same two invariants: the entry log is
append-only, and only authorised maintainers can write to it.

**Off-chain layer** (the main app in this repository). An Express API holds
the RFC 6962 Merkle log (`shared/merkle.js`: leaf `sha256(0x00 || data)`,
node `sha256(0x01 || l || r)`, promotion, never duplication). Release
entries are signed by maintainers with Ed25519 over canonical JSON
(`shared/canonical.js`); the server checks every signature before appending
and signs only the tree head. The browser pages run a seven-stage
verification pipeline — file hash, maintainer signature, revocation,
inclusion proof, pinned server key, pinned tree size, consistency proof
against the root the client pinned on first use — and report one failure
code per stage. The maintainer's private key never leaves the browser; only
public keys and signatures cross the network.

**On-chain layer** (`blockchain/`). The same rules as a Solidity contract,
`ReleaseRegistry.sol`, on a local Hardhat network (chain id 31337, no real
value). An `admin` grants and revokes `maintainer` rights; only maintainers
can call `publish` and `revoke`; both append an entry, and there is no edit
or delete path in the ABI. An unauthorised call is rejected by the contract
itself with a custom error, not by a hidden front-end button. The client
page `contract.html` talks to it with ethers.js v6 through MetaMask.

## 3. What it defends against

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

## 4. Running the app (off-chain)

```
npm install
npm run seed      # builds data/: registry, users, keys, demo release files
npm run dev       # express on :3000 (api) + vite on :5173 (client)
```

Then open `http://localhost:5173`. Demo accounts: `admin / admin123`,
`alice / alice123`, `bob / bob123` (passwords are scrypt-hashed server side;
the first account created on a fresh registry becomes the admin).

- verify page: drop `data/files/sentinel-agent-1.0.0.zip`, watch the seven
  stages and the verdict;
- history page: inspect any entry and its inclusion proof;
- publish page: log in, generate a maintainer key, drop a file, sign and
  publish — then revoke it and re-verify to see stage 3 return `REVOKED`.

To serve the built client and the API together on `http://localhost:3000`:
`npm run build && npm start`.

## 5. Running the blockchain (on-chain)

Two terminals, from the `blockchain/` directory:

```
cd blockchain
npm install
npm run compile   # compiles ReleaseRegistry.sol
npm run node      # terminal 1: local chain on 127.0.0.1:8545 (chain 31337)
npm run deploy    # terminal 2: deploys and writes src/contract-config.json
```

`npm run deploy` writes the contract address and chain id into
`src/contract-config.json`, which the client reads automatically.

Then:

1. open `http://localhost:5173/contract.html` (the On-chain mode page);
2. import a Hardhat test account into MetaMask — `npm run node` prints
   twenty accounts with their private keys in its terminal — and add the
   network with RPC URL `http://127.0.0.1:8545` and chain id `31337` if it
   is not already there;
3. connect, then publish a file (hashed in the browser), revoke it, verify
   a download, and browse the append-only log on the same page.

## 6. Running the tests

Off-chain, from the main directory:

```
npm test          # 56 passing
```

The Merkle suite is exhaustive, not sampled: every inclusion proof for every
leaf of every tree size 1 to 32 (528 combinations) and every consistency
proof for every pair `0 <= m < n <= 32` (527 combinations) is generated,
verified, and then attacked — tampered proof nodes must be rejected, a leaf
hash substituted into an audit path must be rejected (the `0x00`/`0x01`
domain separation), and a tree with one rewritten leaf must fail the
consistency check from the original root. Ed25519 is checked against the
RFC 8032 test vectors, not against itself.

On-chain, from `blockchain/`:

```
npm test          # 19 passing; no running node needed
```

Covers role gating (unauthorised `publish`, `revoke`, and role management
all revert), duplicate and zero-hash rejection, the publish / revoke
lifecycle, events, `verifyDownload` with a tampered hash, and the
append-only guarantee (entries never change, the count only grows).

End-to-end checks (each starts its own scratch server, no dev server needed):

```
npm run demo        # the eight attacks of section 3 — all eight print CAUGHT
npm run demo:happy  # the clean path: pin, verify, publish, append, prove
npm run e2e         # full browser flow against a scratch registry, 12 checks
```
## 6. running the presentation 


```
cd Software-Integrity-Release
cd presentation
npm run build
npm run dev
```
