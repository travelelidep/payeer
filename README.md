# Payeer Payment Gateway

Multi-provider payment processing gateway supporting Stripe, OrcaRail, Circle, BTCPay Server, and a mock provider for development.

## Features

- **Multiple Providers**: Stripe, OrcaRail, Circle, BTCPay Server, Mock
- **Unified API**: Same interface for all providers
- **Demo Mode**: Mock provider for development without real credentials
- **Webhooks**: Handle provider webhooks with signature verification
- **API Key Protection**: Optional key for payment endpoints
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

## Configuration

Demo mode is opt-in. Set `DEMO_MODE=true` in `.env` to use the mock provider.
When demo mode is off, the mock provider is not registered at all, so it cannot
process real traffic.

For production, configure at least one real provider and disable demo mode:

```env
DEMO_MODE=false
DEFAULT_PROVIDER=stripe
STRIPE_SECRET_KEY=sk_live_xxx
STRIPE_PUBLISHABLE_KEY=pk_live_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx

# Recommended: protect payment endpoints
API_KEY=your-strong-random-key
```

When `API_KEY` is set, the payment endpoints require
`Authorization: Bearer <key>` or `X-Api-Key: <key>`. `/health`, `/providers`,
the web UI and the provider webhooks stay public.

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

## Creating a Payment

```bash
curl -X POST http://localhost:3000/payment-intents \
  -H "Content-Type: application/json" \
  -d '{"amount": 10.00, "currency": "USD"}'
```

Response:

```json
{
  "id": "pi_mock_1234567890_abc123",
  "amount": 10,
  "currency": "USD",
  "provider": "mock",
  "status": "pending",
  "clientSecret": "mock_secret_1234567890_abc123",
  "createdAt": "2024-01-15T10:30:00.000Z",
  "updatedAt": "2024-01-15T10:30:00.000Z"
}
```

## Confirming a Payment

```bash
curl -X POST http://localhost:3000/payment-intents/pi_mock_1234567890_abc123/confirm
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

### Mock
- Local simulator
- No real money
- Configurable success/failure
- Only registered when `DEMO_MODE=true`

## Project Structure

```
src/
├── core/
│   ├── types.ts       # Core types and interfaces
│   └── gateway.ts     # Main gateway class
├── providers/
│   ├── base.ts        # Base provider adapter
│   ├── mock.ts        # Mock provider (demo)
│   ├── stripe.ts      # Stripe adapter
│   ├── orca.ts        # OrcaRail adapter
│   ├── circle.ts      # Circle adapter
│   ├── btcpay.ts      # BTCPay Server adapter
│   └── index.ts       # Provider factory
├── api/
│   ├── handlers.ts    # API handlers
│   └── server.ts      # HTTP server
└── index.ts           # Main entry point
```

## Testing

```bash
npm test
```

## Smart Contracts

The `contracts/` directory contains the USDT payment gateway (Hardhat + Foundry).
It is separate from the Node gateway and must be built with its own toolchain:

```bash
cd contracts
npm install
forge install foundry-rs/forge-std
forge test
```

Hardhat is available for compilation and deployment:

```bash
npx hardhat compile
node scripts/deploy.js
```

## License

MIT
