# Polygonscan support ticket — manual verification request

**Subject:** Manual verification request for `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a` (Polygon) — build not reproducible through standard JSON

Hello Polygonscan Support,

I am requesting manual verification of the following contract:

- **Address:** `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a`
- **Network:** Polygon mainnet (chain 137)
- **Creation tx:** `0x45bff3c8b512aa49b577845201ffc55185ace93e38f9f0c9dad8b0ff80da970e`
- **Block:** `98676988`
- **Compiler:** `0.8.20+commit.a1b79de6`
- **Settings:** optimizer enabled, runs 200, `viaIR: true`, `evmVersion: shanghai`
- **Metadata hash:** `5f6bc2e0c792bac83e8a4bf1f38a510a894ee6228bd80fbf3d62b1812ee6471c`

## Summary

The contract was deployed with solc's **import callback** API: the main source is
passed in `sources` and the OpenZeppelin imports are loaded on demand. That
build is fully reproducible and matches the deployment exactly. A **standard
JSON input** containing the same 9 sources with identical settings produces a
different runtime, so the verification service reports `bytecode does NOT
match` even though the metadata hash is identical.

## Reproduction evidence

1. **Import-callback build (the deployment):** 0 differing bytes.
   Runtime `6,713` bytes, creation `8,499` bytes — byte-for-byte identical to
   `artifact/PayeerNexusTokenV2.json`.

2. **Standard JSON, same sources, same settings:** same runtime length
   (`6,713` bytes) but **1,133 differing bytes**, from offset `630` to offset
   `6,626`. The differences are spread across the executable code, not confined
   to the metadata trailer.

3. **Two independent compilers, identical result:**
   - `solc-js 0.8.20+commit.a1b79de6.Emscripten.clang`
   - native `solc 0.8.20+commit.a1b79de6.Linux.g++`

   Both produce the same 1,133-byte difference, so this is not a JS/native
   artefact of the compiler build.

4. **Source ordering is not the cause.** Inlining the sources in
   import-resolution order and in alphabetical order both yield the same
   1,133-byte difference.

5. **On-chain runtime vs artifact:** 12 differing bytes, at offsets
   `961-964`, `3,470-3,473` and `5,759-5,762` — exactly the three `startTime`
   immutable slots. The creation transaction input starts with the artifact's
   creation bytecode.

## What we are asking

Please verify the contract manually using the attached import-callback build, or
tell us a standard JSON input that reproduces the artifact so we can submit it
ourselves.

## Attached package

- `sources/` — `src/PayeerNexusTokenV2.sol` + 8 OpenZeppelin 5.0.2 sources
- `artifact/PayeerNexusTokenV2.json` — exact deployment artifact
- `compile-package.js` — self-contained import-callback build; prints `MATCH`
- `reference/compile.js` — original repo compile script
- `constructor-args.txt` — 288-byte constructor arguments
- `metadata-hash.txt`
- `bytecode-diff.txt` — exact 12-byte diff and immutable slots
- `checksums.txt` — SHA-256 of every file

The package is also downloadable from `https://payeer-v9h9.onrender.com/verification/payeer-verification-package.zip`.

Thank you.
