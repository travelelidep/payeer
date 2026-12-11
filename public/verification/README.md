# PAYN v2 — verificación y evidencia on-chain

**Contrato:** `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a`  
**Red:** Polygon mainnet (chain 137)  
**Tx de creación:** `0x45bff3c8b512aa49b577845201ffc55185ace93e38f9f0c9dad8b0ff80da970e`  
**Compiler:** `0.8.20+commit.a1b79de6.Emscripten.clang`  
**Settings:** optimizer enabled, runs 200, `viaIR: true`, `evmVersion: shanghai`, metadata `bytecodeHash: ipfs`  
**Metadata hash:** `5f6bc2e0c792bac83e8a4bf1f38a510a894ee6228bd80fbf3d62b1812ee6471c`

## Estado

Polygonscan todavía no marca el contrato como verificado. El código fuente y el artifact exacto del deploy están publicados aquí. La verificación estándar de Etherscan/Sourcify falla por una limitación del build, no porque el código sea otro.

## Por qué falla la verificación estándar

El deploy se hizo con `contracts/scripts/compile.js`, que usa un **import callback** de solc: el fuente principal va en `sources` y los imports de OpenZeppelin se cargan aparte. Etherscan y Sourcify recompilan un **standard JSON** con todos los fuentes incluidos. Ese cambio de orden de las unidades de compilación produce un runtime distinto (1.133 bytes de diferencia), aunque el **metadata hash es idéntico**.

- Etherscan V2 responde `bytecode does NOT match`.
- Sourcify v2 responde `extra_file_input_bug` (“metadata hashes match but not the bytecodes”).

## Pruebas

1. El input de la tx de creación empieza exactamente con el **creation bytecode** del artifact `PayeerNexusTokenV2.json` (8.499 bytes) y añade 288 bytes de constructor args.
2. El runtime on-chain solo difiere del artifact en **12 bytes**, todos dentro de los slots del immutable `startTime` (slots en 933, 3442 y 5731; diffs exactos en 961, 3470 y 5759).
3. El paquete incluye `compile-package.js`. Con `solc@0.8.20` reproduce el artifact exacto y imprime `MATCH`.
4. El metadata hash del artifact coincide con el del runtime on-chain.

## Reproducir

```bash
unzip payeer-verification-package.zip
cd payeer-verification-package
npm install
node compile-package.js
```

Salida esperada:

```
solc: 0.8.20+commit.a1b79de6.Emscripten.clang
runtime bytes: 6713
creation bytes: 8499
runtime match: true
creation match: true
MATCH: the package reproduces the exact deployment artifact.
```

## Contenido del paquete

- `artifact/PayeerNexusTokenV2.json` — artifact exacto del deploy (creation + runtime)
- `sources/` — `src/PayeerNexusTokenV2.sol` + los 8 fuentes de OpenZeppelin 5.0.2
- `compile-package.js` — build reproducible con import callback
- `reference/compile.js` — script original del repo
- `constructor-args.txt` — argumentos del constructor (288 bytes)
- `metadata-hash.txt`
- `bytecode-diff.txt` — diff exacto de 12 bytes y slots inmutables
- `checksums.txt` — SHA-256 de todos los archivos

## Petición a soporte de Polygonscan

Verificar el contrato manualmente con este build de import callback, o indicar el standard JSON input exacto que reproduce el artifact. Toda la evidencia está en el ZIP.

Correo listo para enviar: [`support-email.eml`](support-email.eml) — incluye el ZIP adjunto. Destinatario: `support@etherscan.io`.

## Liquidez

- Locker: `0xa89fdb4c8517e9cf2f308ec75d4918446528bf07`
- Tx de lock: `0xd89df6d788916cb11f3ca2933c61ecdd69144b404419fe5c1ea3b45a476fad52`
- LP bloqueados: `999,999.999999999999999`
- Desbloqueo: `2027-12-11T00:00:00Z`
- Beneficiary: `0xb8AE095350e8B141204b4bD61894be08EFed54fc`

---

# PAYN v2 — verification evidence (English)

The contract is deployed and the LP is locked. Polygonscan verification is still pending because the deployment used a solc **import callback** build. Etherscan/Sourcify recompile a standard JSON with all sources inlined; the source-unit order changes and the runtime layout differs by 1,133 bytes, even though the metadata hash matches. The exact deployment artifact and a reproducible build script are included in the package. Please verify manually with this import-callback build, or provide the exact standard JSON input that reproduces the artifact.
