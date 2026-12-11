# PAYN v2 — verification evidence

Contract: `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a` (Polygon mainnet, chain 137)
Creation tx: `0x45bff3c8b512aa49b577845201ffc55185ace93e38f9f0c9dad8b0ff80da970e`
Compiler: `0.8.20+commit.a1b79de6.Emscripten.clang`
Settings: optimizer enabled, runs 200, viaIR true, evmVersion shanghai, metadata bytecodeHash ipfs
Metadata hash: `5f6bc2e0c792bac83e8a4bf1f38a510a894ee6228bd80fbf3d62b1812ee6471c`

## Why this package exists

The contract was deployed with `contracts/scripts/compile.js`, which uses a solc **import callback** (the main source is in `sources`, the OpenZeppelin imports are loaded on demand). Etherscan/Sourcify verify by recompiling a standard JSON input with all sources inlined. That changes the source-unit order and produces a different runtime layout (1,133 bytes differ), even though the metadata hash is identical. This is a tooling limitation, not a source mismatch.

The exact deployment artifact is `artifact/PayeerNexusTokenV2.json`. The creation transaction input starts with its creation bytecode, and the on-chain runtime differs only in the 12 bytes of the `startTime` immutable slots.

## Reproduce the exact artifact

```bash
npm install
node compile-package.js
```

The script prints `MATCH` against `artifact/PayeerNexusTokenV2.json` and writes `recompiled-deployed-bytecode.txt`.

## Request

Please verify the contract manually using this import-callback build, or tell us the exact standard JSON input that reproduces it. The source, settings and metadata hash are all provided.

## Files

- `artifact/PayeerNexusTokenV2.json` — exact deployment artifact (creation + runtime)
- `sources/` — `src/PayeerNexusTokenV2.sol` + the 8 OpenZeppelin 5.0.2 sources
- `compile-package.js` — self-contained import-callback build
- `reference/compile.js` — original repo compile script
- `constructor-args.txt` — 288-byte constructor arguments
- `metadata-hash.txt`
- `bytecode-diff.txt` — exact 12-byte diff and immutable slots
- `checksums.txt` — SHA-256 of the artifact and sources
