# Polygonscan support ticket — manual verification request

**Subject:** Manual verification request for `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a` (Polygon) — import-callback build

Hello Polygonscan Support,

I am requesting manual verification of the following contract:

- **Address:** `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a`
- **Network:** Polygon mainnet (chain 137)
- **Creation tx:** `0x45bff3c8b512aa49b577845201ffc55185ace93e38f9f0c9dad8b0ff80da970e`
- **Compiler:** `0.8.20+commit.a1b79de6.Emscripten.clang`
- **Settings:** optimizer enabled, runs 200, `viaIR: true`, `evmVersion: shanghai`
- **Metadata hash:** `5f6bc2e0c792bac83e8a4bf1f38a510a894ee6228bd80fbf3d62b1812ee6471c`

The contract was deployed with a solc **import callback** build: the main source is in `sources` and the OpenZeppelin imports are loaded on demand. The exact deployment artifact is attached. The creation transaction input starts with the artifact's creation bytecode (8,499 bytes), and the on-chain runtime differs only in the 12 bytes of the `startTime` immutable slots.

Standard JSON verification fails with `bytecode does NOT match` even though the metadata hash matches, because the standard JSON input recompiles all sources in a different order. This is a source-unit ordering issue, not a source mismatch.

The attached package contains:

- `sources/` — `src/PayeerNexusTokenV2.sol` + 8 OpenZeppelin 5.0.2 sources
- `artifact/PayeerNexusTokenV2.json` — exact deployment artifact
- `compile-package.js` — self-contained import-callback build; prints `MATCH`
- `reference/compile.js` — original repo compile script
- `constructor-args.txt` — 288-byte constructor arguments
- `metadata-hash.txt`
- `bytecode-diff.txt` — exact 12-byte diff and immutable slots
- `checksums.txt` — SHA-256 of every file

Could you verify the contract manually with this build, or tell us the exact standard JSON input that reproduces the artifact?

Thank you.
