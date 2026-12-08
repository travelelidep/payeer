import { describe, it, expect } from 'vitest';
import { createHmac } from 'crypto';
import { StripeProvider } from '../src/providers/stripe.js';
import { OrcaProvider } from '../src/providers/orca.js';
import { CircleProvider } from '../src/providers/circle.js';
import { BTCPayProvider } from '../src/providers/btcpay.js';

function hmac(payload: string, secret: string, encoding: 'hex' | 'base64' = 'hex'): string {
  return createHmac('sha256', secret).update(payload).digest(encoding);
}

const payload = JSON.stringify({ type: 'payment.succeeded', id: 'evt_1' });

describe('Webhook signature verification', () => {
  it('Orca accepts a valid HMAC signature', async () => {
    const secret = 'orca_secret';
    const provider = new OrcaProvider({ apiKey: 'key', webhookSecret: secret });

    const event = await provider.handleWebhook(payload, hmac(payload, secret));

    expect(event.provider).toBe('orca');
    expect(event.type).toBe('payment.succeeded');
  });

  it('Orca rejects an invalid signature', async () => {
    const provider = new OrcaProvider({ apiKey: 'key', webhookSecret: 'orca_secret' });

    await expect(provider.handleWebhook(payload, 'deadbeef')).rejects.toThrow(/Invalid OrcaRail/);
  });

  it('Orca rejects when no secret is configured', async () => {
    const provider = new OrcaProvider({ apiKey: 'key' });

    await expect(provider.handleWebhook(payload, 'whatever')).rejects.toThrow(/not configured/);
  });

  it('Circle accepts a valid base64 HMAC signature', async () => {
    const secret = 'circle_secret';
    const provider = new CircleProvider({ apiKey: 'key', webhookSecret: secret });

    const event = await provider.handleWebhook(payload, hmac(payload, secret, 'base64'));

    expect(event.provider).toBe('circle');
    expect(event.type).toBe('payment.succeeded');
  });

  it('Circle rejects an invalid signature', async () => {
    const provider = new CircleProvider({ apiKey: 'key', webhookSecret: 'circle_secret' });

    await expect(provider.handleWebhook(payload, hmac(payload, 'wrong', 'base64'))).rejects.toThrow(/Invalid Circle/);
  });

  it('BTCPay accepts a sha256-prefixed HMAC signature', async () => {
    const secret = 'btcpay_secret';
    const provider = new BTCPayProvider({
      url: 'https://btcpay.local',
      apiKey: 'key',
      storeId: 'store',
      webhookSecret: secret,
    });

    const event = await provider.handleWebhook(payload, 'sha256=' + hmac(payload, secret));

    expect(event.provider).toBe('btcpay');
    expect(event.type).toBe('payment.succeeded');
  });

  it('BTCPay rejects an invalid signature', async () => {
    const provider = new BTCPayProvider({
      url: 'https://btcpay.local',
      apiKey: 'key',
      storeId: 'store',
      webhookSecret: 'btcpay_secret',
    });

    await expect(provider.handleWebhook(payload, 'sha256=deadbeef')).rejects.toThrow(/Invalid BTCPay/);
  });

  it('Stripe verifies the signature over the raw body', async () => {
    const secret = 'whsec_test_secret';
    const provider = new StripeProvider({
      secretKey: 'sk_test_123',
      publishableKey: 'pk_test_123',
      webhookSecret: secret,
    });

    const stripePayload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'payment_intent.succeeded',
      created: Math.floor(Date.now() / 1000),
      data: { object: { id: 'pi_1' } },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', secret)
      .update(`${timestamp}.${stripePayload}`)
      .digest('hex');

    const event = await provider.handleWebhook(stripePayload, `t=${timestamp},v1=${signature}`);

    expect(event.provider).toBe('stripe');
    expect(event.type).toBe('payment_intent.succeeded');
  });

  it('Stripe rejects an invalid signature', async () => {
    const provider = new StripeProvider({
      secretKey: 'sk_test_123',
      publishableKey: 'pk_test_123',
      webhookSecret: 'whsec_test_secret',
    });

    await expect(provider.handleWebhook(payload, 't=1,v1=deadbeef')).rejects.toThrow();
  });
});
