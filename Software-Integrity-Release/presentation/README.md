# Software Release Integrity Registry — interactive presentation

A 14-slide interactive deck (React + Vite + TypeScript + Tailwind + Motion), kept separate from the rest of the repository.

## Present it

- **Offline, no install:** open `dist/index.html` by double-clicking it. It is a single self-contained file, with fonts, logo and code inlined.
- **Dev server:** `npm install`, then `npm run dev`, then open http://localhost:5180
- **Rebuild the single file:** `npm run build`

| Key | Action |
| --- | --- |
| → / Space / PageDown | next slide |
| ← / PageUp | previous slide |
| Home / End | first / last slide |
| F | fullscreen |
| G (or O) | overview: jump to any slide |
| N | speaker notes and sources for the current slide |
| Esc | close the overlay |

The URL hash (`#/6`) deep-links to a slide. The on-screen controls hide when the mouse is idle.

## What is computed live

All hashes, signatures and proofs shown in the deck are real. They are computed in the browser with SHA-256 and Ed25519 (`@noble/*`) and with an RFC 6962 Merkle implementation (`src/lib/merkle.ts`). The 16-entry registry, the maintainers (alice, bob, carol) and the keys are **illustrative**: the keys come from fixed seeds so the deck looks the same every time.

`src/lib/registry.ts` re-implements the documented seven-stage pipeline and the eight scenarios. Slides 8 and 9 run that code, so the failure codes on screen are derived from it, not typed in. It is the presentation's own re-implementation of the design in `document/`. The project's real demo is `npm run demo` in the application repository.

`src/lib/contract.ts` is a teaching model of `ReleaseRegistry.sol`, built from the abridged source and the test descriptions in the Complete Guide (ch. 13). Slide 11 runs it. It models the admin and maintainer roles, the six custom errors (`NotAdmin`, `NotMaintainer`, `ZeroHash`, `DuplicateRelease`, `ReleaseNotFound`, `AlreadyRevoked`), the append-only entries array, `publish`, `revoke` and `verifyDownload`. It is not the EVM. The real contract runs on Hardhat's local chain (31337) through `contract.html` and is covered by the project's 19 Hardhat tests (`npx hardhat test`). The addresses shown are Hardhat's public default test accounts.

