# Payeer Payment Gateway

Multi-provider payment processing gateway supporting Stripe, OrcaRail, Circle and BTCPay Server.

## Features

- **Multiple Providers**: Stripe, OrcaRail, Circle, BTCPay Server
- **Unified API**: Same interface for all providers
- **Webhooks**: Handle provider webhooks with signature verification
- **API Key Protection**: Optional key for payment endpoints
- **Idempotent Payments**: `Idempotency-Key` header prevents duplicate charges
- **Rate Limits & Audit Log**: per-IP limits and an append-only audit trail
- **Server-Verified Rewards**: mining units must be recorded server-side
- **Single Wallet**: one shared `public/wallet.js` for the app and `/mining`
- **TypeScript**: Full type safety

## Quick Start

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env

# Start development server
npm run dev
```

## Acceso

No hay registro con correo ni contraseña. La identidad es la wallet conectada
(MetaMask o WalletConnect). La wallet
`0xb8ae095350e8b141204b4bd61894be08efed54fc` se muestra como **Administrador**;
las demás se muestran como **Usuario**.

## Configuration

Configure at least one real provider. Without credentials the server still
starts and serves the site and `/mining`, but payment endpoints return `503`
instead of simulating money.

```env
DEFAULT_PROVIDER=stripe
STRIPE_SECRET_KEY=sk_live_xxx
STRIPE_PUBLISHABLE_KEY=pk_live_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx

# Recommended: protect payment endpoints and the audit log
API_KEY=your-strong-random-key
```

When `API_KEY` is set, the payment endpoints require
`Authorization: Bearer <key>` or `X-Api-Key: <key>`. `/health`, `/providers`,
the web UI and the provider webhooks stay public.

### Render

`render.yaml` defines the `payeer` web service on an always-on `starter` plan
(the free plan sleeps and drops in-memory state) plus a managed Postgres
`payeer-db` with daily backups. A real provider must be configured; otherwise
payments return `503` while the rest of the site keeps running. In the Render dashboard,
set:

- `DEFAULT_PROVIDER` = `stripe` (or `orca`, `circle`, `btcpay`).
- The matching credentials, e.g. `STRIPE_SECRET_KEY`,
  `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`.
- `REPORT_SIGNER_KEY` for PAYN v2 vouchers (same key as the server).
- `API_KEY` only if the web UI/API clients send it.
- `MINING_UNITS_MODE=verified` and, optionally, `MINING_REPORT_SECRET` for the
  trusted relay that records mining units.
- `DATABASE_URL` is wired automatically from `payeer-db`.

Without provider credentials, `/health` reports an empty `providers` array and
the payment page shows `SIN PROVEEDOR`. If `/mining` returns 404, Render is
running an older commit; deploy the latest branch.

## Tarifas

Una sola tabla, definida en `src/core/fees.ts` y expuesta en `GET /api/fees`:

| Concepto | Tarifa | Detalle |
|---|---|---|
| Pagos (gateway) | 2% | El comercio recibe el 98%. |
| Intercambio | 1.5% | Conversión instantánea. |
| Cashback al pagador | 0.5% | Incluido en la comisión de pagos. |
| Referidos (1 nivel) | 5% | Solo el referidor directo; sin segundo nivel. |

Los costes de proveedor (Stripe 1.5%, OrcaRail 0.5%, Circle variable, BTCPay 0%)
son pass-through y se suman aparte. No existe un rango "1%–10%": el 10% es solo
el tope técnico de `feeBps` en el contrato, no una tarifa.

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /health | Health check |
| GET | /providers | List available providers |
| POST | /payment-intents | Create payment intent |
| GET | /payment-intents/:id | Get payment intent |
| POST | /payment-intents/:id/confirm | Confirm payment intent |
| POST | /payment-intents/:id/cancel | Cancel payment intent |
| POST | /webhook/:provider | Handle provider webhook |
| GET | /api/fees | Single fee table |
| GET | /api/audit | Audit log (requires `API_KEY`) |
| GET | /api/mining/units | Verified units for a wallet |
| POST | /api/mining/units | Trusted relay records units (API key or HMAC) |

## Creating a Payment

```bash
curl -X POST http://localhost:3000/payment-intents \
  -H "Content-Type: application/json" \
  -d '{"amount": 10.00, "currency": "USD"}'
```

Response:

```json
{
  "id": "pi_1234567890_abc123",
  "amount": 10,
  "currency": "USD",
  "provider": "stripe",
  "status": "pending",
  "clientSecret": "pi_1234567890_abc123_secret_xyz",
  "createdAt": "2024-01-15T10:30:00.000Z",
  "updatedAt": "2024-01-15T10:30:00.000Z"
}
```

## Confirming a Payment

```bash
curl -X POST http://localhost:3000/payment-intents/pi_1234567890_abc123/confirm
```

## Webhooks

Webhooks are verified with each provider's signature. A webhook request is
rejected with `500` when the signature is missing or invalid, or when the
provider's webhook secret is not configured.

| Provider | Header | Verification |
|----------|--------|--------------|
| Stripe | `Stripe-Signature` | HMAC-SHA256 with `STRIPE_WEBHOOK_SECRET` |
| OrcaRail | `X-Webhook-Signature` | HMAC-SHA256 hex with `ORCA_WEBHOOK_SECRET` |
| Circle | `X-Circle-Signature` + `X-Circle-Key-Id` | ECDSA-SHA256 with the public key fetched from Circle using `CIRCLE_API_KEY` |
| BTCPay | `BTCPay-Sig` (`sha256=...`) | HMAC-SHA256 with `BTCPAY_WEBHOOK_SECRET` |

## Providers

### Stripe
- Cards, wallets, bank transfers
- 1.5% + fee, settles in USD
- Requires US entity (preview for EU/HK/MX/CH)

### OrcaRail
- 70+ blockchain networks
- 0.5% fee, first 100 free
- Signed webhooks
- Stablecoin focused

### Circle
- USDC payments
- Requires US/SG entity
- Developer wallets API

### BTCPay Server
- Self-hosted, 0% fee
- No custody, you reconcile
- Bitcoin + Lightning

## Payeer Nexus (PAYN) — minería on-chain en Polygon

Token ERC-20 **`payeer nexus` / `payn`** (18 decimales) con minería pagada por el
propio contrato. La red por defecto es **Polygon mainnet (`chainId 137`)**, no Amoy.

### Arquitectura (3 piezas)

1. **Contrato** — `contracts/src/PayeerNexusToken.sol`
   - El suministro inicial se acuña **al propio contrato** como fondo de recompensas.
   - `claimMiningReward(...)` exige un vale firmado por `reportSigner`, con
     `deadline`, anti-replay por `reportHash`, halving por intervalos, tope anual,
     tope por cobro y espera entre cobros.
   - El dueño puede pausar y ajustar firmante/parámetros, pero **no puede sacar el fondo**.
2. **Relé** — `src/mining/voucher.ts`
   - Firma vales con la clave secp256k1 del oráculo.
   - Digest exacto: `keccak256(abi.encode(chainId, contract, user, reportHash, relay, store, uptime, call, reputation, deadline))`.
3. **Frontend** — `public/mining.html` + `public/mining.js`
   - Conecta MetaMask, añade/cambia Polygon, calcula el score, pide el vale, envía
     `claimMiningReward`, muestra el fondo e importa el token en MetaMask.

### Compilar y desplegar

```bash
cd contracts
npm install
npm run compile                 # genera contracts/artifacts/PayeerNexusToken.json
cp .env.example .env
# Edita .env: RPC_URL, DEPLOYER_KEY, OWNER_ADDRESS, REPORT_SIGNER_ADDRESS
DRY_RUN=true npm run deploy:token   # simula, estima gas y coste; no envía
npm run deploy:token                # despliega de verdad
```

`OWNER_ADDRESS` es obligatorio y debe ser tu cartera de MetaMask; el script no lo
sustituye por el deployer. `DEPLOYER_KEY` solo paga el gas. `REPORT_SIGNER_ADDRESS`
es la dirección pública del oráculo; su clave privada va únicamente en
`REPORT_SIGNER_KEY` del servidor.

El suministro es fijo: el "tope anual de emisión" limita cuántos PAYN salen del fondo
cada año, no acuña tokens nuevos.

### Configurar el relé

```bash
CHAIN_ID=137
MINING_CONTRACT=0x...            # dirección devuelta por deploy-token.js
REPORT_SIGNER_KEY=0x...          # clave privada del oráculo (solo servidor)
VOUCHER_TTL_SECONDS=600
REWARD_FACTOR=1000000000000000
MINING_FEE_RECIPIENT=0xb8AE095350e8B141204b4bD61894be08EFed54fc  # recibe la comisión en POL
MINING_FEE_POL=0.02              # comisión por cobro (0 = gratis)
REFERRAL_SHARE_BPS=500           # 5% del fee para el referido (tope 500)
MINING_FREE_USERS=0xb8AE095350e8B141204b4bD61894be08EFed54fc  # wallets exentas (owner)
MINING_FEE_CONFIRMATIONS=1
MINING_UNITS_MODE=verified       # producción: unidades verificadas en servidor
MINING_REPORT_SECRET=            # opcional: HMAC del relé para /api/mining/units
# MINING_ALLOWED_USER=0x...      # opcional: allowlist; vacío = minería pública
```

### PAYN v2 (split on-chain)

El contrato v1 es inmutable y no reparte comisión ni referido. Para el modelo
"todos ganamos" se añadió `PayeerNexusTokenV2`:

- Supply: 1.000.000 PAYN.
- Owner: 100.000 PAYN al desplegar (10%).
- Pool de minería: 900.000 PAYN (90%).
- Cada cobro: 90% usuario, 5% owner, 5% referido. Sin referido: 95% usuario, 5% owner.
- Límites: 1.000 PAYN por cobro, 1 hora de cooldown, 100.000 PAYN/año y halving anual.
- El owner también puede minar; sin referido recibe el 95% como usuario + 5% como owner.

Despliegue: `public/deploy-payn-v2.html` (temporal). Tras desplegar, actualiza:

```
MINING_CONTRACT=<nueva dirección>
MINING_CONTRACT_VERSION=2
MINING_OWNER_ADDRESS=0xb8AE095350e8B141204b4bD61894be08EFed54fc
MINING_FEE_RECIPIENT=          # vacío: sin fee off-chain para no duplicar
```

El contrato v1 queda deprecado; su pool no se migra automáticamente.

### Minería pública, comisión y referidos

- Las recompensas se verifican en el servidor. En `MINING_UNITS_MODE=verified`
  (producción), `POST /api/mining/voucher` ignora las unidades del cliente y solo
  firma las que el relé registró en `POST /api/mining/units` (API key o firma HMAC
  con `MINING_REPORT_SECRET`). `client` es solo para desarrollo local.
- Cada cobro paga una comisión de `MINING_FEE_POL` POL a `MINING_FEE_RECIPIENT`
  (tu MetaMask). El owner está exento vía `MINING_FREE_USERS`.
- Referidos: **un solo nivel**, `REFERRAL_SHARE_BPS` con tope de 500 bps (5%).
  No hay segundo nivel ni comisiones apiladas. Los créditos en POL se acumulan en
  `/api/mining/referrals?address=...` y el owner los liquida manualmente.
- Límites: 1.000 PAYN por cobro, 1 hora de cooldown, 100.000 PAYN/año y halving
  anual.
- PAYN no es dinero: su valor depende de que exista mercado/liquidez. La comisión
  en POL es el ingreso real del owner; el 2% del dashboard es una estimación y el
  ingreso real se liquida fuera de la app.

Endpoints públicos:

- `GET /api/fees` → tabla única de tarifas y política de referidos.
- `GET /api/mining/config` → `{ configured, chainId, contract, reportSigner, weights, rewardFactor, unitsMode, referral }`
- `GET /api/mining/units?user=0x...` → unidades verificadas y score de esa wallet.
- `POST /api/mining/units` → el relé registra unidades. Requiere `API_KEY` o una
  firma HMAC válida con `MINING_REPORT_SECRET`.
- `POST /api/mining/voucher` → valida dirección/unidades, firma y devuelve el vale.
  Si falta `MINING_CONTRACT` o `REPORT_SIGNER_KEY`, responde **503**. En modo
  `verified`, responde **403** si la wallet no tiene unidades registradas.
- `GET /api/audit?limit=100` → registro de auditoría. Requiere `API_KEY`.

El relé puede registrar unidades con el script incluido:

```bash
MINING_REPORT_SECRET=... npm run mining:report -- \
  --url https://payeer.onrender.com --user 0x... --call 100000
```

La página `/mining` ya no acepta unidades escritas a mano: muestra solo las que
el relé registró en el servidor.

La interfaz está en `http://localhost:3000/mining`. Si no hay proveedor inyectado,
la página usa el MetaMask SDK: abre MetaMask para confirmar y vuelve automáticamente
a Payeer, sin redirigir la pestaña. Opcionalmente puedes configurar un Project ID de
[Reown](https://cloud.reown.com) en `<meta name="walletconnect-project-id">` de
`public/mining.html` para usar WalletConnect con otras wallets.

### Prueba de extremo a extremo

Con un nodo local en `chainId 137`:

```bash
anvil --chain-id 137
npm run mining:e2e
```

El script despliega el token, comprueba metadatos, compara el digest del backend con
`digestFor` del contrato, verifica la firma, acepta un vale válido con `staticCall`,
rechaza uno manipulado, ejecuta un cobro real y comprueba el anti-replay.

### Gas de despliegue (referencia)

- Gas estimado: **1.752.689**; con margen del 30 %: **2.278.495**.
- A **275 gwei**: **0,626586125 POL**.
- A **30 gwei**: **0,06835485 POL**.
- El precio del gas en Polygon cambia; consulta `eth_gasPrice` antes de enviar.
- El usuario necesita POL para el gas de su cobro. El contrato paga PAYN, no gas.

### Seguridad y límites antes de lanzar

- **Guarda las dos claves antes de desplegar.** Si pierdes la del dueño, no podrás
  pausar ni cambiar parámetros. Si pierdes la del firmante, el fondo queda bloqueado.
  El contrato es inmutable; no hay recuperación.
- `REPORT_SIGNER_KEY` nunca va al frontend, al repo ni a un log. Genera la clave en
  tu máquina con
  `node -e "console.log(require('ethers').Wallet.createRandom().privateKey)"`,
  guárdala en un gestor de contraseñas o copia offline, y pon solo su dirección en
  `REPORT_SIGNER_ADDRESS`.
- La firma es sobre el **digest crudo**, no EIP-191. `verifyMessage` no coincide;
  usa `recoverAddress(digest, signature)`.
- **Unidades verificadas:** `POST /api/mining/voucher` ya no confía en el cliente.
  En modo `verified`, solo firma unidades registradas por el relé en
  `POST /api/mining/units` (API key o HMAC). El relé debe medir el aporte real
  (uptime, llamadas, almacenamiento) antes de registrar unidades.
- El dueño puede pausar y cambiar parámetros. Usa una multisig o tu MetaMask, nunca
  la wallet del servidor.
- No hay mint posterior, impuestos ni `permit`; el suministro es fijo.

### Estado de verificación

- `npm test`: **48/48**.
- `forge test`: **37/37** (15 del token v1 + 15 del token v2 + 7 del gateway).
- Vales v2 verificados contra el contrato desplegado: la firma recupera al
  `reportSigner`; cobro real simulado en fork de Polygon con split 90/5/5 OK.
- Relé: `/api/mining/config` responde `version:2`, `split` 5%/5% y `fee.enabled:false`.
- **Contrato activo en Polygon mainnet**: `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a` (v2).

### Despliegue actual (Polygon mainnet, v2)

- Contrato: `0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a`
- Transacción: `0x45bff3c8b512aa49b577845201ffc55185ace93e38f9f0c9dad8b0ff80da970e`
- Bloque: `98676988`
- Owner: `0xb8AE095350e8B141204b4bD61894be08EFed54fc`
- Report signer: `0x7801162BD07A5f14a23ea7FCbF3AcE49077a46bF`
- Gas usado: `1.856.317`; coste: `0,6005185495 POL` a `323,5 gwei`
- Estado on-chain: `name=payeer nexus`, `symbol=payn`, `decimals=18`,
  `totalSupply=1.000.000 PAYN`, `owner balance=100.000 PAYN`,
  `rewardPool=900.000 PAYN`, `paused=false`.
- Split por cobro: 90% usuario, 5% owner, 5% referido; sin referido 95%/5%.
- v1 (`0xd8e7C3F8AbC3Aa77abDa6d60daF71E1D5632E16D`) queda deprecado; su pool de
  1.000.000 PAYN no se migra.

> **Dominio operativo:** `https://payeer-v9h9.onrender.com`. Existe una copia
> antigua del servicio en `https://payeer.onrender.com` que sigue firmando con el
> `reportSigner` retirado (`0x7801…46bF`); los cobros iniciados ahí revierten
> porque el contrato espera `0x9daa…1504`. No usar ese dominio.
- Pendiente: verificar el código v2 en Polygonscan (requiere `POLYGONSCAN_API_KEY`)
  y revisión de seguridad/tokenomics antes de dar valor real al token.

## Cumplimiento

Ver [`COMPLIANCE.md`](./COMPLIANCE.md). La revisión legal de licencias y AML por
país es externa y bloqueante antes de operar con dinero real. La app muestra un
aviso visible mientras no haya proveedor configurado y la revisión esté completa.

## Project Structure

```
src/
├── core/
│   ├── types.ts       # Core types and interfaces
│   └── gateway.ts     # Main gateway class
├── mining/
│   ├── config.ts      # Mining env/config and weights
│   └── voucher.ts     # Raw digest (no EIP-191/712), sign and verify vouchers
├── providers/
│   ├── base.ts        # Base provider adapter
│   ├── stripe.ts      # Stripe adapter
│   ├── orca.ts        # OrcaRail adapter
│   ├── circle.ts      # Circle adapter
│   ├── btcpay.ts      # BTCPay Server adapter
│   └── index.ts       # Provider factory
├── api/
│   ├── handlers.ts    # API handlers
│   └── server.ts      # HTTP server + mining endpoints
└── index.ts           # Main entry point

public/
├── index.html         # Payment dashboard
├── mining.html        # PAYN mining UI
└── mining.js          # MetaMask + voucher client

contracts/
├── src/PayeerNexusToken.sol
├── scripts/compile.js
├── scripts/deploy-token.js
└── test/PayeerNexusToken.t.sol

scripts/e2e-mining.ts  # End-to-end mining test
```

## Testing

```bash
npm test                 # 48 Vitest tests (gateway, webhooks, mining, security)
cd contracts && forge test   # 22 Foundry tests (15 token + 7 gateway)
npm run mining:e2e       # requires a local anvil on chain 137
```

## Smart Contracts

The `contracts/` directory contains two independent pieces:

- `PayeerNexusToken` — ERC-20 + signed mining rewards (solc 0.8.20, OpenZeppelin 5).
- `USDTPaymentGateway` — USDT payment gateway (Hardhat + Foundry).

```bash
cd contracts
npm install
npm run compile              # solc 0.8.20, optimizer 200, writes artifacts/
npm run deploy:token         # PayeerNexusToken, env-driven, no keys in code
forge test                   # both contracts
```

The USDT gateway keeps using Hardhat:

```bash
npx hardhat compile
node scripts/deploy.js
```

## License

MIT
